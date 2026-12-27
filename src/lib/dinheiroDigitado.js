/**
 * O dinheiro DIGITADO: a leitura do que a pessoa escreve num campo de dinheiro
 * (ou de percentual), e o valor guardado mostrado de volta com vírgula.
 *
 * Rodada 330 (TD096). Os campos de dinheiro eram o campo de número do navegador
 * (`type="number"`). Com a interface do navegador em inglês, esse campo descarta
 * a vírgula sem aviso: "8,50" vira 850 e "1,005" vira 1005, com o gravar ligado.
 * O campo agora é texto (`CampoDinheiro`, em components/shared), e quem decide o
 * valor é esta leitura, que entende vírgula e ponto e diz o porquê quando não dá
 * para entender, em vez de adivinhar.
 *
 * O que vale:
 * - "8,50", "8.50", "1.234,56", "1234,56" e "1,234.56": com os dois sinais, o
 *   último é o dos centavos e o outro separa o milhar, em grupos de três;
 * - com um sinal só, uma vez, ele é o dos centavos ("8.5" e "8,5");
 * - com o ponto mais de uma vez, é milhar ("1.234.567").
 *
 * O que é recusado, com a frase para a tela:
 * - letra, espaço no meio ou outro sinal; o negativo;
 * - mais casas que o campo guarda (dinheiro guarda duas: "1,005" não é
 *   arredondado calado, a pessoa confere);
 * - o ponto seguido de três números, sem vírgula, com um a três números antes
 *   ("1.234"): no Brasil é mil duzentos e trinta e quatro, para o navegador é
 *   um real e pouco. A tela pergunta, em vez de gravar um dos dois. A recusa
 *   vem marcada (`duvida`), para o campo só perguntar quando a pessoa sai dele:
 *   quem digita "1.234,56" passa por "1.234" (ajuste 3 da revisão). Com quatro
 *   números ou mais antes do ponto ("1000.500"), o ponto não pode ser o do
 *   milhar, e é o dos centavos;
 * - o ponto de milhar fora do lugar ("1.23,45"). O milhar ainda pela metade
 *   ("1.234.5", a caminho de "1.234.567,89") também vem marcado como dúvida;
 * - o valor que não cabe no banco (numeric(12,2)).
 *
 * A conta dos centavos é a de `centavosDoPreco`, sobre os dígitos do texto, sem
 * passar por binário.
 */
import { centavosDoPreco } from "@/features/cardapio/regras/arredondarPreco";

// O maior valor que numeric(12,2) guarda, em centavos (o mesmo limite do preço do produto).
const CENTAVOS_MAXIMOS = 999999999999;
const EXTENSO = ["zero", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez"];

const frases = (percentual) => ({
  caracteres: percentual
    ? "Digite só números, com vírgula se precisar. Exemplo: 2,5"
    : "Digite só números, com vírgula nos centavos. Exemplo: 8,50",
  negativo: percentual ? "O percentual não pode ser negativo." : "O valor não pode ser negativo.",
  virgulas: "Use uma vírgula só, antes dos centavos. Exemplo: 1.234,56",
  grupos: "Confira os pontos: o ponto separa o milhar, como em 1.234,56",
  grande: percentual
    ? "Percentual grande demais: confira o número digitado."
    : "Valor grande demais: o maior que o sistema guarda é R$ 9.999.999.999,99.",
});

function fraseDasCasas(casas, percentual) {
  if (casas === 2) return `Use no máximo dois números depois da vírgula. Exemplo: ${percentual ? "2,5" : "8,50"}`;
  return `Use no máximo ${EXTENSO[casas] ?? casas} números depois da vírgula.`;
}

// O ponto seguido de três números, sem vírgula, com um a três números antes
// ("1.234"; com quatro ou mais, o ponto é o dos centavos e a frase não chega
// aqui). Com duas casas, só o milhar cabe no campo, e a frase mostra como
// escrever. Com mais casas (a nota
// manual, a compra, a ficha técnica), "5.879" também pode ser o litro a R$ 5,879,
// e a frase mostra as duas escritas (ajuste 2 da revisão da rodada 330).
function fraseDoPontoAmbiguo(inteira, depois, casas) {
  if (casas <= 2) return `Se for mil reais ou mais, escreva com vírgula nos centavos: ${inteira}.${depois},00`;
  const reais = inteira.replace(/^0+/, "");
  return `Se for R$ ${reais} e pouco, escreva ${reais},${depois}; se for mil reais ou mais, escreva ${reais}.${depois},00`;
}

const recusa = (erro) => ({ vazio: false, valor: null, erro });
// A recusa que pode deixar de ser recusa com o resto da digitação ("1.234" a
// caminho de "1.234,56"): o campo só a mostra quando a pessoa sai dele.
const duvida = (erro) => ({ ...recusa(erro), duvida: true });
const VAZIO = Object.freeze({ vazio: true, valor: null, erro: null });

// A parte inteira com o separador de milhar no lugar: 1 a 3 dígitos e grupos de três.
const milharCerto = (inteira, sinal) =>
  new RegExp(`^\\d{1,3}(\\${sinal}\\d{3})+$`).test(inteira);

// O milhar com ponto com o último grupo ainda pela metade: "1.234." e
// "1.234.5" a caminho de "1.234.567".
const milharPelaMetade = /^\d{1,3}(\.\d{3})+\.\d{0,2}$/;

/**
 * Lê o texto de um campo de dinheiro. Pura.
 *
 * @param {string|null|undefined} texto - o que está no campo
 * @param {{ casas?: number, percentual?: boolean }} [opcoes] - `casas`: quantas
 *   casas depois da vírgula o campo guarda (2 no dinheiro; 6 no custo de 1 grama
 *   da ficha técnica); `percentual`: o campo é de %, e as frases falam disso
 * @returns {{ vazio: boolean, valor: number|null, erro: string|null, duvida?: true }}
 *   `valor` em reais (ou em %), `null` quando vazio ou recusado; `erro` é a frase
 *   da tela; `duvida` marca a pergunta do ponto, que o campo mostra ao sair dele
 */
export function lerValorDigitado(texto, { casas = 2, percentual = false } = {}) {
  const frase = frases(percentual);
  const original = String(texto ?? "").trim();
  if (!original) return VAZIO;

  // O "R$" de quem cola um valor, e o "%" no fim do percentual.
  let s = original.replace(/^r\$\s*/i, "");
  if (percentual) s = s.replace(/\s*%$/, "");
  if (s.startsWith("-") && /\d/.test(s)) return recusa(frase.negativo);
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return recusa(frase.caracteres);

  const virgulas = s.split(",").length - 1;
  const pontos = s.split(".").length - 1;
  let inteira;
  let casasDigitadas = "";

  if (virgulas > 0 && pontos > 0) {
    // Os dois sinais: o último é o dos centavos, e ele aparece uma vez só.
    const decimal = s.lastIndexOf(",") > s.lastIndexOf(".") ? "," : ".";
    const milhar = decimal === "," ? "." : ",";
    if ((decimal === "," ? virgulas : pontos) > 1) return recusa(decimal === "," ? frase.virgulas : frase.grupos);
    const corte = s.lastIndexOf(decimal);
    inteira = s.slice(0, corte);
    casasDigitadas = s.slice(corte + 1);
    if (!milharCerto(inteira, milhar)) return recusa(frase.grupos);
    inteira = inteira.split(milhar).join("");
  } else if (virgulas > 1) {
    return recusa(frase.virgulas);
  } else if (pontos > 1) {
    // Só pontos, mais de um: são de milhar, e o número é inteiro. O último grupo
    // ainda pela metade ("1.234.", "1.234.5") é quem está digitando
    // "1.234.567,89": a frase espera a pessoa sair do campo (ajuste 3).
    if (!milharCerto(s, ".")) {
      return milharPelaMetade.test(s) ? duvida(frase.grupos) : recusa(frase.grupos);
    }
    inteira = s.split(".").join("");
  } else {
    const sinal = virgulas === 1 ? "," : pontos === 1 ? "." : null;
    [inteira, casasDigitadas = ""] = sinal ? s.split(sinal) : [s];
    // "1.234": mil ou um real e pouco? Só no dinheiro, só com algo antes do
    // ponto, e só com um a três números antes dele: com quatro ou mais
    // ("1000.500"), o milhar seria "1.000.500", e o ponto é o dos centavos
    // (ajuste 3 da revisão da rodada 330).
    if (sinal === "." && !percentual && casasDigitadas.length === 3 && /[1-9]/.test(inteira) && inteira.length <= 3) {
      return duvida(fraseDoPontoAmbiguo(inteira, casasDigitadas, casas));
    }
  }

  if (casasDigitadas.length > casas) return recusa(fraseDasCasas(casas, percentual));
  const canonico = `${inteira || "0"}.${casasDigitadas || "0"}`;

  // Com duas casas, os centavos são exatos (não há o que arredondar); com mais,
  // o limite confere o valor arredondado ao centavo, e o valor fica com as casas.
  const centavos = centavosDoPreco(canonico);
  if (!Number.isFinite(centavos) || centavos > CENTAVOS_MAXIMOS) return recusa(frase.grande);
  const lido = casas <= 2 ? centavos / 100 : Number(canonico);
  return { vazio: false, valor: lido === 0 ? 0 : lido, erro: null };
}

/**
 * A frase do campo que volta à tela vazio enquanto a tela guarda NaN (ajuste 1
 * da revisão da rodada 330). O texto que não era valor fica só dentro do campo;
 * quando o campo sai de cena e volta (troca de aba, "Vender também avulso"
 * desligado e ligado), o texto se perdeu, mas a tela continua sem gravar. A
 * frase diz o que fazer. (A troca de R$ para % no ajuste do fechamento não
 * chega aqui: ela limpa o valor.) Pura.
 *
 * @param {{ percentual?: boolean }} [opcoes]
 * @returns {string}
 */
export function fraseDoValorPerdido({ percentual = false } = {}) {
  return percentual
    ? "Digite de novo: o que estava escrito não é um percentual. Exemplo: 2,5"
    : "Digite de novo: o que estava escrito não é um valor. Exemplo: 8,50";
}

/**
 * O valor guardado (número, ou texto como o banco devolve: "32.50") como número.
 * Vazio vira `null`; o que não é número vira NaN. Pura.
 *
 * @param {number|string|null|undefined} guardado
 * @param {{ casas?: number, percentual?: boolean }} [opcoes]
 * @returns {number|null}
 */
export function valorGuardado(guardado, opcoes) {
  if (guardado === null || guardado === undefined) return null;
  if (typeof guardado === "number") return guardado;
  const texto = String(guardado).trim();
  if (!texto) return null;
  // O texto do banco e o String() de um número ("8.5", "-3", "1e-7").
  if (/^-?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(texto)) return Number(texto);
  const lido = lerValorDigitado(texto, { casas: 6, ...opcoes });
  return lido.erro ? Number.NaN : lido.valor;
}

/**
 * Dois valores são o mesmo para o campo: os dois vazios, os dois inválidos (NaN)
 * ou o mesmo número. Pura.
 */
export function mesmoValor(a, b) {
  const x = valorGuardado(a);
  const y = valorGuardado(b);
  if (x === null || y === null) return x === y;
  if (Number.isNaN(x) || Number.isNaN(y)) return Number.isNaN(x) && Number.isNaN(y);
  return Math.abs(x - y) < 1e-9;
}

/**
 * O valor guardado como ele aparece para editar: com vírgula, sem separador de
 * milhar ("1234,56"), com duas casas no dinheiro e só as que tem no percentual.
 * Vazio e inválido aparecem vazios. Pura.
 *
 * @param {number|string|null|undefined} guardado
 * @param {{ casas?: number, percentual?: boolean }} [opcoes]
 * @returns {string}
 */
export function textoParaEditar(guardado, { casas = 2, percentual = false } = {}) {
  const n = valorGuardado(guardado, { casas, percentual });
  if (n === null || !Number.isFinite(n)) return "";
  return n.toLocaleString("pt-BR", {
    minimumFractionDigits: percentual ? 0 : 2,
    maximumFractionDigits: Math.max(casas, percentual ? 0 : 2),
    useGrouping: false,
  });
}

/**
 * O valor do campo no formato que as listas guardadas em jsonb (itens da compra,
 * ingredientes da ficha) sempre tiveram: o texto com ponto que o campo de número
 * do navegador entregava ("8.5"), ou "" no vazio. O texto que veio do banco e
 * não foi mexido fica como está. NaN não chega aqui: a tela não grava com ele.
 * Pura.
 *
 * @param {number|string|null|undefined} guardado
 * @returns {string}
 */
export function textoParaGuardar(guardado) {
  if (guardado === null || guardado === undefined) return "";
  if (typeof guardado === "number") return Number.isFinite(guardado) ? String(guardado) : "";
  return String(guardado);
}
