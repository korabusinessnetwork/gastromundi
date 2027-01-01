/**
 * Passo a passo para quem não sabe onde achar a Inscrição Estadual nem como
 * gerar o CSC (pedido do dono, 2026-12-03). Fica dentro da Configuração
 * fiscal, embaixo de cada campo.
 *
 * Cada Sefaz tem o seu portal: RS tem o texto do próprio estado; as outras
 * UFs recebem o caminho geral, que vale em todas. Nome de menu muda com o
 * tempo, por isso o texto diz o que procurar, não o clique exato.
 */

const IE_GERAL = {
  titulo: "Não sei onde achar a Inscrição Estadual",
  passos: [
    "Pergunte ao contador da empresa: ele sempre tem esse número.",
    "Ou procure o comprovante de inscrição estadual da empresa (o \"cartão\" de inscrição), que fica com os documentos de abertura.",
    "Ou consulte pelo CNPJ no Sintegra (sintegra.gov.br): escolha o estado da empresa, digite o CNPJ e copie o número da Inscrição Estadual.",
    "Digite só os números no campo Inscrição Estadual e toque em Salvar.",
  ],
  dica: "Quem emite a nota fiscal do consumidor (bar, café, restaurante, loja) precisa ter Inscrição Estadual. Se a empresa não tiver, fale com o contador antes de ligar a nota: sem ela, a Sefaz recusa as notas.",
};

const IE_RS = {
  ...IE_GERAL,
  passos: [
    "Pergunte ao contador da empresa: ele sempre tem esse número.",
    "Ou consulte pelo CNPJ no site da Receita Estadual do RS (sefaz.rs.gov.br), na consulta de cadastro de contribuinte, ou no Sintegra (sintegra.gov.br, escolhendo RS).",
    "A Inscrição Estadual do RS tem 10 números (aparece como 000/0000000). Digite só os números no campo e toque em Salvar.",
  ],
};

const CSC_GERAL = {
  titulo: "Não sei como gerar o CSC",
  passos: [
    "Entre no portal da Sefaz do seu estado com o certificado digital da empresa (o mesmo que você enviou aqui).",
    "Procure a área da NFC-e e a opção do CSC (Código de Segurança do Contribuinte).",
    "Gere um CSC para homologação (teste). O sistema começa em teste, e o CSC de produção é outro.",
    "A Sefaz mostra dois dados: o número do CSC, curto (por exemplo 000001), e o código, uma sequência longa de letras e números.",
    "Digite o número no campo Número do CSC e toque em Salvar. Cole o código no campo Senha do CSC, no quadro do certificado, e toque em Salvar.",
  ],
  dica: "Se o portal pedir credenciamento para emitir NFC-e antes de gerar o CSC, ele é feito ali mesmo; muitas vezes o contador já fez. Quando os testes derem certo, gere o CSC de produção e troque os dois campos antes de passar para Produção.",
};

const CSC_RS = {
  ...CSC_GERAL,
  passos: [
    "Entre no portal da Receita Estadual do RS (sefaz.rs.gov.br) com o certificado digital da empresa (o mesmo que você enviou aqui).",
    "Procure a área da NFC-e e a opção do CSC (Código de Segurança do Contribuinte).",
    "Gere um CSC para homologação (teste). O sistema começa em teste, e o CSC de produção é outro.",
    "A Receita mostra dois dados: o número do CSC, curto (por exemplo 000001), e o código, uma sequência longa de letras e números.",
    "Digite o número no campo Número do CSC e toque em Salvar. Cole o código no campo Senha do CSC, no quadro do certificado, e toque em Salvar.",
  ],
};

const POR_UF = { RS: { ie: IE_RS, csc: CSC_RS } };

/**
 * @param {"ie"|"csc"} assunto
 * @param {string} uf
 * @returns {{titulo: string, passos: string[], dica: string}}
 */
export function tutorialFiscal(assunto, uf) {
  const doEstado = POR_UF[String(uf ?? "").trim().toUpperCase()];
  if (assunto === "csc") return doEstado?.csc ?? CSC_GERAL;
  return doEstado?.ie ?? IE_GERAL;
}
