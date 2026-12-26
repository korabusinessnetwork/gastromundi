// A venda de mentira das prévias do papel. Itens genéricos de propósito: é um
// exemplo mostrado a todo estabelecimento, não pode ser o cardápio de nenhum
// (decisão 017).
export const VENDA_EXEMPLO = {
  comanda: "42",
  items: [
    { name: "Prato do dia", qty: 2, price: 32.5, obs: ["sem cebola"] },
    { name: "Refrigerante lata", qty: 1, price: 6, obs: [] },
  ],
  valorTaxa: 7.1,
  total: 78.1,
  pagamentos: [{ metodo: "pix", valor: 78.1, troco: 0 }],
};

/**
 * O QR Code da prévia (rodada 323). Não é um Pix: quem apontar o celular para o
 * exemplo lê esta frase, e não uma cobrança na conta do dono. Tem o tamanho de um
 * código de verdade, para o desenho sair igual.
 */
export const QR_CODE_DE_EXEMPLO =
  "EXEMPLO. Este QR Code nao cobra nada. Na conta de verdade, aqui vai o Pix com o valor da conta, na chave do estabelecimento, para o cliente pagar da mesa.";
