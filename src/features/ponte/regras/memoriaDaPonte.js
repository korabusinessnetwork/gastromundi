// O que o caixa sabe do Kora Printer (a Ponte) deste computador e que não pode
// se perder quando a saída monta a tela do zero (rodada 235, ajuste 1).
//
// A Ponte é uma só por computador e não sabe que alguém saiu:
//   - `cicloAtivo`: nunca dois ciclos ao mesmo tempo. O ciclo de quem saiu ainda
//     pode estar gravando um pedido do celular, que continua na Ponte até ser
//     confirmado. Um segundo ciclo pegaria o mesmo pedido e o lançaria de novo.
//   - `processados`: os pedidos já gravados. Se a confirmação se perdeu, o ciclo
//     seguinte só confirma, seja de quem for. O id nasce no celular e não se repete.
//   - `dono`: de que estabelecimento ela é, na última vez que ela disse ou aceitou
//     o vínculo. Os pedidos que ela guarda são do dono, e só entram na conta dele.
//
// Já o que não saiu no papel é do estabelecimento, e só ele vê (`de`).

/** Fábrica (e não objetos soltos) para os testes rodarem isolados. */
export function criarMemoriaDaPonte() {
  const porEstabelecimento = new Map();
  return {
    cicloAtivo: false,
    processados: new Set(),
    /** @type {string|null} null enquanto ela não disse, nem aceitou o vínculo */
    dono: null,
    /**
     * O que falta no papel deste estabelecimento: a última resposta de GET
     * /impressao, as impressões que nem chegaram à fila da Ponte e o que alguém
     * já foi conferir.
     * @returns {{fila: object|null, falhasLocais: Map, dispensadas: Set}}
     */
    de(dono) {
      if (!porEstabelecimento.has(dono)) {
        porEstabelecimento.set(dono, { fila: null, falhasLocais: new Map(), dispensadas: new Set() });
      }
      return porEstabelecimento.get(dono);
    },
  };
}

/** A memória deste computador, enquanto a página estiver aberta. */
export const memoriaDaPonte = criarMemoriaDaPonte();
