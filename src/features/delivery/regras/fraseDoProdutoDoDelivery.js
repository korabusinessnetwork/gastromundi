import { fraseDaGravacaoDoProduto, fraseDaRecusa } from "@/features/cardapio/regras/recusaDeAcesso";
import { cadastroJaGravado } from "@/features/cardapio/regras/cadastroSemResposta";
import { isErroDeRede } from "@/lib/offline/rede";

// O Salvar do produto do delivery (ModalProduto) grava em etapas: o cadastro do
// produto (`products`, no produto novo e no modo só delivery), a foto (enviada
// ou copiada da galeria) e a camada do delivery (`produto_delivery`, um upsert
// por produto, que repetir não duplica). A frase de cada falha nunca é o texto
// do banco ou do navegador: diz o que já ficou gravado e o que resolve (ajuste
// da integração da rodada 298). A etapa do cadastro usa a frase do Cadastro de
// Produtos (`fraseDaGravacaoDoProduto`, rodada 300), menos no produto novo sem
// resposta, que tem a frase do delivery.
//
// Ajuste 2 da integração da rodada 298 (feito no ajuste 3 da integração das
// rodadas 298 a 300):
// - o produto novo sem resposta do banco: o Salvar seguinte relê a lista e, se
//   achar o produto gravado sem resposta, termina o mesmo produto
//   (`conferirCadastrosSemResposta`). A frase manda deixar a janela aberta e
//   tocar em Salvar, e diz onde o produto aparece se a pessoa fechar: no
//   integrado, em "Escolher e importar" (ou no cardápio, com "Publicar produto
//   novo automaticamente" ligado); no só delivery, em lugar nenhum do Delivery
//   (ou no cardápio, com a mesma chave ligada);
// - a foto que falha não segura mais a camada do delivery: ela é gravada com a
//   foto que já estava (nenhuma, no produto novo), e a frase fala só da foto;
// - a foto nova já enviada (o arquivo do produto é trocado no mesmo lugar, que o
//   site usa) com a camada do delivery que falha não diz "Nada foi gravado".
//
// Segundo ajuste da revisão da rodada 300: a releitura que falha antes do Salvar
// seguinte ("conferir") só diz que não há internet quando é falta de internet. A
// recusa de acesso ou da mensalidade tem a frase dela, e o resto manda tocar em
// Salvar de novo; antes, tudo virava "Sem internet", e a pessoa esperava uma
// internet que já tinha voltado.
//
// Rodada 336 (TD093): o Salvar seguinte manda o cadastro com a mesma chave da
// tentativa. Se o banco terminou de gravar a primeira depois da releitura, ele recusa
// a chave repetida: a frase diz que o cadastro já estava gravado e manda tocar em
// Salvar, que o acha pela chave. Antes ela seria "Nada foi gravado".

const CONFIRA_A_INTERNET = "Confira a internet e toque em Salvar de novo.";

/** O que resolve, quando não é recusa nem falta de internet. */
const O_QUE_FAZER = {
  foto: "Tente uma foto JPG ou PNG de até 8 MB.",
  galeria: "Toque em Salvar de novo ou escolha outra foto.",
  delivery: "Toque em Salvar de novo.",
};

const NAO_SABE_SE_GRAVOU = "Sem internet, não deu para saber se o cadastro foi gravado.";
const TOQUE_EM_SALVAR = "Deixe a janela aberta e toque em Salvar quando a internet voltar: se ele já foi gravado, o Salvar termina o mesmo produto.";
const SE_FECHAR_NO_INTEGRADO = "Se fechar, procure o nome no cardápio e em “Escolher e importar” antes de cadastrar de novo.";
const SE_FECHAR_NO_SO_DELIVERY = "Fechada a janela, ele pode ficar gravado sem aparecer no cardápio do delivery.";
const NAO_DEU_PARA_CONFERIR = "Não deu para conferir se o cadastro foi gravado.";
const SALVAR_DE_NOVO_CONFERE = "Toque em Salvar de novo: se ele já foi gravado, o Salvar termina o mesmo produto.";
const JA_ESTAVA_GRAVADO = "O cadastro deste produto já tinha sido gravado. Toque em Salvar de novo: o Salvar termina o mesmo produto, sem repetir.";

/**
 * O produto novo do delivery cujo cadastro ficou sem resposta do banco. Não
 * afirma que nada foi gravado, manda tocar em Salvar (que confere antes) e diz a
 * verdade sobre onde o produto aparece se a janela for fechada.
 *
 * @param {{ integrado?: boolean }} contexto - `integrado`: o Delivery junto com o PDV
 */
function semRespostaNoProdutoNovo({ integrado = false } = {}) {
  return `${NAO_SABE_SE_GRAVOU} ${TOQUE_EM_SALVAR} ${seFechar(integrado)}`;
}

function seFechar(integrado) {
  return integrado ? SE_FECHAR_NO_INTEGRADO : SE_FECHAR_NO_SO_DELIVERY;
}

/**
 * A releitura da lista que falhou antes do Salvar seguinte a um cadastro sem
 * resposta. Sem internet, a frase do cadastro sem resposta; na recusa de acesso ou
 * da mensalidade, a frase da recusa; no resto, tocar em Salvar de novo.
 */
function fraseDaConferencia(erro, { integrado = false } = {}) {
  const recusa = fraseDaRecusa(erro, { composta: true });
  if (!recusa && isErroDeRede(erro)) return semRespostaNoProdutoNovo({ integrado });
  return `${NAO_DEU_PARA_CONFERIR} ${recusa ?? SALVAR_DE_NOVO_CONFERE} ${seFechar(integrado)}`;
}

/** A foto que não foi, depois de "mas". */
function fotoQueFaltou(etapa) {
  return etapa === "galeria" ? "a foto da galeria não foi usada" : "a foto não foi enviada";
}

/** O que resolve, depois da frase que já disse o que foi gravado. */
function oQueResolve(erro, etapa) {
  return fraseDaRecusa(erro, { composta: true })
    ?? (isErroDeRede(erro) ? CONFIRA_A_INTERNET : O_QUE_FAZER[etapa] ?? O_QUE_FAZER.delivery);
}

/** A camada do delivery que falhou, dizendo o que já ficou gravado. */
function fraseDaCamada(erro, { novo, produtoGravado, fotoEnviada, fotoFalhou }) {
  const semRede = !fraseDaRecusa(erro) && isErroDeRede(erro);
  const resolve = oQueResolve(erro, "delivery");
  if (!produtoGravado) {
    // A edição no integrado não grava o cadastro. Sem foto nova enviada, nada
    // foi gravado, e a frase é a da edição.
    if (!fotoEnviada) return fraseDaGravacaoDoProduto(erro);
    const faltou = semRede ? "sem internet não deu para saber se a descrição foi salva" : "a descrição não foi salva";
    return `A foto nova foi enviada, mas ${faltou}. ${resolve}`;
  }
  if (novo) {
    const entrou = semRede
      ? "sem internet não deu para saber se ele entrou no cardápio do delivery"
      : fotoFalhou ? "ele ainda não entrou no cardápio do delivery" : "ainda não entrou no cardápio do delivery";
    const foto = fotoFalhou ? `${fotoQueFaltou(fotoFalhou)} e ` : "";
    return `O produto foi cadastrado, mas ${foto}${entrou}. ${resolve}`;
  }
  if (fotoEnviada) {
    const faltou = semRede ? "sem internet não deu para saber se a descrição foi salva" : "a descrição não";
    return `O nome e o preço foram salvos e a foto nova foi enviada, mas ${faltou}. ${resolve}`;
  }
  const faltou = semRede ? "sem internet não deu para saber se a foto e a descrição foram salvas" : "a foto e a descrição não";
  return `O nome e o preço foram salvos, mas ${faltou}. ${resolve}`;
}

/**
 * A frase da falha no Salvar do produto do delivery. Pura.
 *
 * @param {object|null|undefined} erro
 * @param {{
 *   etapa: "produto"|"conferir"|"foto"|"galeria"|"delivery",
 *   novo?: boolean,
 *   produtoGravado?: boolean,
 *   integrado?: boolean,
 *   fotoEnviada?: boolean,
 *   fotoFalhou?: false|"foto"|"galeria",
 * }} contexto
 *   `etapa`: "conferir" é a releitura da lista antes do Salvar seguinte a um
 *   cadastro sem resposta (o erro é o da releitura: sem internet, recusa ou
 *   outro); "foto" e "galeria" são a foto que falhou com a camada
 *   do delivery já gravada; "delivery" é a camada que falhou.
 *   `novo`: o cadastro de um produto, e não a edição. `produtoGravado`: o nome e
 *   o preço já foram gravados (neste Salvar, ou num anterior do mesmo produto
 *   novo). `integrado`: o Delivery junto com o PDV. `fotoEnviada`: a foto nova
 *   já foi para o lugar do produto. `fotoFalhou`: a etapa da foto que falhou
 *   antes da camada.
 */
export function fraseDoSalvarDoProduto(erro, {
  etapa, novo = false, produtoGravado = false, integrado = false, fotoEnviada = false, fotoFalhou = false,
} = {}) {
  if (etapa === "conferir") return fraseDaConferencia(erro, { integrado });
  if (etapa === "produto") {
    if (novo && cadastroJaGravado(erro)) return JA_ESTAVA_GRAVADO;
    const semResposta = novo && !fraseDaRecusa(erro) && erro?.code !== "sessao_mudou" && isErroDeRede(erro);
    return semResposta ? semRespostaNoProdutoNovo({ integrado }) : fraseDaGravacaoDoProduto(erro, { novo });
  }
  if (etapa === "foto" || etapa === "galeria") {
    // A camada do delivery já foi gravada com a foto de antes: só a foto faltou.
    const comeco = novo ? "O produto entrou no cardápio do delivery" : "O resto foi salvo";
    return `${comeco}, mas ${fotoQueFaltou(etapa)}. ${oQueResolve(erro, etapa)}`;
  }
  return fraseDaCamada(erro, { novo, produtoGravado, fotoEnviada, fotoFalhou });
}
