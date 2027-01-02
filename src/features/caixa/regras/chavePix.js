// Chave Pix do estabelecimento: tipos, conferência por tipo e as frases da tela.
// Rodada 230. A migration 20270301 confere tudo de novo no banco, com as mesmas
// regras (cenário 130, bloco 3), porque quem troca a chave desvia o dinheiro.

import { formatarDocumento, validarCpf, validarCnpj } from "@/lib/documento";
import { apenasDigitosTelefone, formatarTelefone } from "@/lib/telefone";
import { isErroDeRede } from "@/lib/offline/rede";
import { LIMITE_CIDADE_PIX, LIMITE_NOME_PIX, textoDoPix } from "./codigoPix";

/**
 * Os tipos de chave, na ordem da tela: primeiro as recomendadas. A chave fica
 * visível para quem paga, e a aleatória e o CNPJ não expõem o dono.
 */
export const TIPOS_CHAVE_PIX = [
  { id: "aleatoria", rotulo: "Chave aleatória", exemplo: "123e4567-e12b-12d1-a456-426655440000", recomendada: true },
  { id: "cnpj", rotulo: "CNPJ", exemplo: "11.222.333/0001-81", recomendada: true, teclado: "numeric" },
  { id: "cpf", rotulo: "CPF", exemplo: "000.000.000-00", teclado: "numeric" },
  { id: "telefone", rotulo: "Celular", exemplo: "(11) 91234-5678", teclado: "tel" },
  { id: "email", rotulo: "E-mail", exemplo: "financeiro@seurestaurante.com.br", teclado: "email" },
];

/** Os cargos que registram venda no banco, e por isso leem a chave (20270301). */
export const QUEM_LE_A_CHAVE_PIX = ["admin", "gerente", "caixa"];

/** Código do erro da leitura feita por um login sem o cargo que lê. */
export const SEM_LEITURA = "SEM_LEITURA";

export const rotuloTipoChavePix = (tipo) => TIPOS_CHAVE_PIX.find((t) => t.id === tipo)?.rotulo ?? "Chave Pix";

const ALEATORIA = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const EMAIL = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
const LIMITE_EMAIL = 77;
// DDD sem zero e celular começando em 9: a chave de telefone do Pix é celular.
const CELULAR = /^[1-9][1-9]9[0-9]{8}$/;

function celularSemPais(bruto) {
  const digitos = apenasDigitosTelefone(bruto);
  if (digitos.length === 13 && digitos.startsWith("55")) return digitos.slice(2);
  // "+1 11..." é de outro país, e não um celular daqui.
  return bruto.startsWith("+") ? "" : digitos;
}

/**
 * Confere a chave pelo tipo e devolve como ela vai para o banco e para o QR
 * Code (CPF e CNPJ só com números, celular com +55, e-mail e aleatória em
 * minúsculas).
 *
 * @param {string} tipo id de TIPOS_CHAVE_PIX
 * @param {string} bruto o que foi digitado ou colado
 * @returns {{ chave: string|null, erro: string|null }}
 */
export function normalizarChavePix(tipo, bruto) {
  const texto = String(bruto ?? "").trim();
  const recusa = (erro) => ({ chave: null, erro });
  if (tipo === "cpf") {
    return /^[0-9./ -]+$/.test(texto) && validarCpf(texto)
      ? { chave: texto.replace(/[^0-9]/g, ""), erro: null }
      : recusa("Este CPF não está certo, confira os números.");
  }
  if (tipo === "cnpj") {
    if (/[a-z]/i.test(texto)) return recusa("Ainda não aceitamos CNPJ com letras aqui, use a chave aleatória.");
    return /^[0-9./ -]+$/.test(texto) && validarCnpj(texto)
      ? { chave: texto.replace(/[^0-9]/g, ""), erro: null }
      : recusa("Este CNPJ não está certo, confira os números.");
  }
  if (tipo === "telefone") {
    const celular = /^[0-9+() -]+$/.test(texto) ? celularSemPais(texto) : "";
    return CELULAR.test(celular)
      ? { chave: `+55${celular}`, erro: null }
      : recusa("Digite o celular com DDD, como (11) 91234-5678.");
  }
  if (tipo === "email") {
    const email = texto.toLowerCase();
    return email.length <= LIMITE_EMAIL && EMAIL.test(email)
      ? { chave: email, erro: null }
      : recusa("Este e-mail não está certo, confira.");
  }
  if (tipo === "aleatoria") {
    const aleatoria = texto.toLowerCase();
    return ALEATORIA.test(aleatoria)
      ? { chave: aleatoria, erro: null }
      : recusa("Copie a chave aleatória inteira do aplicativo do banco, com os tracinhos.");
  }
  return recusa("Escolha o tipo da chave.");
}

/** A chave como a pessoa reconhece na tela. */
export function formatarChavePix(tipo, chave) {
  const texto = String(chave ?? "");
  if (tipo === "cpf" || tipo === "cnpj") return formatarDocumento(texto, tipo);
  if (tipo === "telefone") return formatarTelefone(texto.replace(/^\+55/, ""));
  return texto;
}

/**
 * Confere o cadastro inteiro. Com tudo certo devolve `dados` como vão para o
 * banco (nome e cidade já sem acento, como saem no QR Code); senão, `dados` é
 * null e `erros` diz o que falta em cada campo.
 *
 * @returns {{ dados: {tipo:string, chave:string, nome:string, cidade:string}|null, erros: Record<string,string> }}
 */
export function conferirCadastroPix({ tipo, chave, nome, cidade }) {
  const erros = {};
  const normalizada = normalizarChavePix(tipo, chave);
  if (normalizada.erro) erros.chave = normalizada.erro;
  const nomeTexto = textoDoPix(nome, LIMITE_NOME_PIX);
  if (!nomeTexto) erros.nome = "Digite o nome de quem recebe.";
  const cidadeTexto = textoDoPix(cidade, LIMITE_CIDADE_PIX);
  if (!cidadeTexto) erros.cidade = "Digite a cidade.";
  if (Object.keys(erros).length > 0) return { dados: null, erros };
  return { dados: { tipo, chave: normalizada.chave, nome: nomeTexto, cidade: cidadeTexto }, erros };
}

export const CHAVE_PIX_AINDA_NAO = "O cadastro da chave Pix ainda não está disponível. Tente de novo mais tarde.";
export const CHAVE_PIX_OUTRA_ABA = "Outra aba deste navegador entrou em outro estabelecimento. Nada foi alterado, saia e entre de novo para mudar a chave Pix.";
// O banco pode ter gravado antes de a resposta se perder: a frase não afirma
// nem que mudou nem que não mudou.
export const CHAVE_PIX_SEM_CONFIRMACAO = "Não deu para confirmar se a mudança entrou. Confira a internet e tente de novo.";
export const CHAVE_PIX_NAO_SALVA = "Não deu para mudar a chave Pix. Nada foi alterado, tente de novo.";

// Texto técnico do Postgres que nunca vai para a tela.
const TECNICO = /permission denied|violates|policy|does not exist|syntax|null value/i;

/**
 * A recusa do banco ao salvar ou remover a chave, como a tela mostra. Erro sem
 * código não veio do banco (rede, tempo limite, servidor no caminho), e aí não
 * dá para saber se a mudança entrou.
 *
 * @param {{ code?: string, message?: string }|null|undefined} error
 * @returns {string|null} null quando não houve erro
 */
export function recusaDaChavePix(error) {
  if (!error) return null;
  if (isErroDeRede(error) || !error.code) return CHAVE_PIX_SEM_CONFIRMACAO;
  if (error.code === "PGRST202" || error.code === "42883") return CHAVE_PIX_AINDA_NAO;
  const mensagem = String(error.message ?? "");
  // Cargo, mensalidade e dado errado: frases nossas, da migration 20270301.
  if ((error.code === "42501" || error.code === "22023") && mensagem && !TECNICO.test(mensagem)) return mensagem;
  return CHAVE_PIX_NAO_SALVA;
}

const nomeEUsuario = (nome, usuario) => (usuario && usuario !== nome ? `${nome} (${usuario})` : nome);

/**
 * Uma linha do registro das trocas em uma frase: quem fez o quê. Mostra a chave
 * de antes e a de depois, porque é o que o dono precisa para saber para onde o
 * dinheiro foi.
 *
 * Quem fez é a conta (`t.conta`, achada pelo login gravado), com o nome e o
 * usuário de hoje. O nome e o usuário gravados na linha são texto da hora, e
 * qualquer administrador muda os próprios para os de outra pessoa: só valem
 * quando a conta não existe mais.
 *
 * @param {object} t linha de listarTrocasDaChavePix
 * @returns {string}
 */
export function fraseDaTrocaDaChave(t) {
  const quem = t.conta ? nomeEUsuario(t.conta.nome, t.conta.usuario) : nomeEUsuario(t.quem_nome, t.quem);
  const depois = formatarChavePix(t.tipo, t.chave);
  const antes = formatarChavePix(t.tipo_antes, t.chave_antes);
  if (t.acao === "cadastrou") return `${quem} cadastrou a chave ${depois}`;
  if (t.acao === "removeu") return `${quem} removeu a chave ${antes}`;
  if (t.chave === t.chave_antes) return `${quem} mudou o nome ou a cidade de quem recebe, com a mesma chave`;
  return `${quem} trocou a chave ${antes} por ${depois}`;
}

/**
 * O que o dono precisa saber sobre o nome que aparece na linha: a conta foi
 * excluída, ou na hora da mudança ela usava outro nome ou outro usuário.
 *
 * @param {object} t linha de listarTrocasDaChavePix
 * @returns {string|null} null quando o cadastro continua igual
 */
export function avisoDeQuemTrocou(t) {
  if (!t.conta) return "Esta conta foi excluída. O nome é o que estava no cadastro na hora da mudança.";
  const naHora = nomeEUsuario(t.quem_nome, t.quem);
  return naHora === nomeEUsuario(t.conta.nome, t.conta.usuario) ? null : `Na hora da mudança, o cadastro desta conta dizia ${naHora}.`;
}
