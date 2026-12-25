import { fraseDaGravacaoDoProduto, fraseDaRecusa } from "@/features/cardapio/regras/recusaDeAcesso";
import { isErroDeRede } from "@/lib/offline/rede";

// O Salvar do produto do delivery (ModalProduto) grava em etapas: o cadastro do
// produto (`products`, no produto novo e no modo só delivery), a foto (enviada
// ou copiada da galeria) e a camada do delivery (`produto_delivery`, um upsert
// por produto, que repetir não duplica). A frase de cada falha nunca é o texto
// do banco ou do navegador: diz o que já ficou gravado e o que resolve (ajuste
// da integração da rodada 298). A etapa do cadastro usa a frase do Cadastro de
// Produtos (`fraseDaGravacaoDoProduto`, rodada 300), que no produto novo sem
// resposta não afirma que nada foi gravado e manda conferir a lista.

const CONFIRA_A_INTERNET = "Confira a internet e toque em Salvar de novo.";

/** O que resolve, quando não é recusa nem falta de internet. */
const O_QUE_FAZER = {
  foto: "Tente uma foto JPG ou PNG de até 8 MB.",
  galeria: "Toque em Salvar de novo ou escolha outra foto.",
  delivery: "Toque em Salvar de novo.",
};

/** O que não foi gravado, depois de "mas". */
function oQueFaltou(etapa, { novo, semRede }) {
  if (etapa === "foto") return "a foto não foi enviada";
  if (etapa === "galeria") return "a foto da galeria não foi usada";
  if (novo) {
    return semRede
      ? "sem internet não deu para saber se ele entrou no cardápio do delivery"
      : "ainda não entrou no cardápio do delivery";
  }
  return semRede
    ? "sem internet não deu para saber se a foto e a descrição foram salvas"
    : "a foto e a descrição não";
}

/**
 * A frase da falha no Salvar do produto do delivery. Pura.
 *
 * @param {object|null|undefined} erro
 * @param {{ etapa: "produto"|"foto"|"galeria"|"delivery", novo?: boolean, produtoGravado?: boolean }} contexto
 *   `novo`: o cadastro de um produto, e não a edição. `produtoGravado`: o nome e
 *   o preço já foram gravados (neste Salvar, ou num anterior do mesmo produto novo).
 */
export function fraseDoSalvarDoProduto(erro, { etapa, novo = false, produtoGravado = false } = {}) {
  if (etapa === "produto") return fraseDaGravacaoDoProduto(erro, { novo });
  // A edição no integrado não grava o cadastro: falhando a camada do delivery,
  // nada foi gravado, e a frase é a da edição.
  if (etapa === "delivery" && !produtoGravado) return fraseDaGravacaoDoProduto(erro);

  const semRede = isErroDeRede(erro);
  const faltou = oQueFaltou(etapa, { novo, semRede });
  const comeco = produtoGravado
    ? `${novo ? "O produto foi cadastrado" : "O nome e o preço foram salvos"}, mas ${faltou}.`
    : `${faltou.charAt(0).toUpperCase()}${faltou.slice(1)}.`;
  // A primeira parte já disse o que ficou gravado: a recusa vem sem o "Nada foi gravado".
  const resolve = fraseDaRecusa(erro, { composta: true })
    ?? (semRede ? CONFIRA_A_INTERNET : O_QUE_FAZER[etapa]);
  return `${comeco} ${resolve}`;
}
