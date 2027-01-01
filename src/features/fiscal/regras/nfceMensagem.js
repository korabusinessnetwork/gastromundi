// Mensagem humana para o desfecho da emissão de NFC-e.
//
// A modal do cupom mostrava o `detalhe` cru do resultado — texto de
// desenvolvedor ("Failed to fetch (xxxxx.supabase.co)") na frente do
// consumidor, que além de não ajudar ninguém no balcão ainda expunha o
// endereço interno do banco. Aqui o desfecho vira uma frase que o operador
// entende e sabe o que fazer com ela.
//
// Frente 5 do raio-x da nota fiscal (2026-12-20): cada recusa conhecida tem o
// seu desfecho (T-11), e só a falha de conexão de verdade promete "assim que a
// conexão voltar". O motivo da SEFAZ chega traduzido (T-3, nfceRejeicoes.js),
// o certificado recusado vira aviso e pendência (C-3, S-2, T-9) e a falta de
// imposto diz o nome dos produtos (T-1).
//
// Lógica pura (sem React, sem rede) para nascer testada. O texto que vai à tela
// não leva travessão nem emoji (CLAUDE.md).

import { limparDetalheTecnico, traduzirRejeicao } from "./nfceRejeicoes";

export { limparDetalheTecnico };

/**
 * Desfechos em que o pedido da nota fica guardado neste aparelho e o sistema
 * tenta de novo sozinho. `erro` é a falha de conexão (ou o servidor que não
 * respondeu); os outros são pendências que se resolvem sem ninguém emitir de
 * novo: a sessão volta, o certificado é trocado, a venda sobe, a emissão que
 * já corria termina. `numero_reservado` volta para a fila com limite de
 * tentativas (C-5, ver o dreno). Qualquer outro desfecho não entra na fila.
 */
export const DESFECHOS_QUE_FICAM_NA_FILA = Object.freeze([
  "erro", "sessao", "certificado", "configuracao", "em_andamento", "venda_nao_gravada", "numero_reservado",
]);

/** O pedido desta nota fica na fila do aparelho? */
export function notaFicaNaFila(resultado) {
  return DESFECHOS_QUE_FICAM_NA_FILA.includes(resultado?.status);
}

/**
 * C-5: quantas falhas com número reservado o aparelho aceita para a mesma
 * venda antes de parar de pedir a nota. Cada falha gasta um número que o
 * gerente precisa inutilizar.
 */
export const LIMITE_FALHAS_COM_NUMERO_RESERVADO = 3;

// Saem da fila no reenvio: a nota tem destino, a venda não tem nota, ou
// tentar de novo não resolve (T-1, T-11, C-4).
const SAEM_DA_FILA_NO_DRENO = new Set([
  "autorizada", "rejeitada", "pendente", "desligada", "sem_valor",
  "cadastro_fiscal", "venda_cancelada", "nao_confere", "recusada",
]);

/**
 * O que o reenvio da fila faz com o pedido de nota depois de uma tentativa.
 *
 * `sai`: o pedido sai da fila. `desistiu`: saiu porque chegou ao limite de
 * falhas com número reservado (C-5), e o gerente precisa ser avisado.
 * `marcar`: campos a gravar no pedido que fica (a contagem das falhas com
 * número reservado e os números gastos).
 *
 * Fica na fila tudo o que não sai, inclusive o desfecho desconhecido (a nota
 * não pode sumir), a falta de certificado (sem_chave) e a falta de permissão
 * de quem está logado agora, que outro login pode resolver.
 *
 * @param {{status?: string, numero?: number|null}|null} resultado
 * @param {{falhasComNumero?: number, numerosReservados?: Array<number>}} [op]
 * @returns {{sai: boolean, desistiu?: boolean, falhasComNumero?: number,
 *   numerosReservados?: Array<number>, marcar?: object}}
 */
export function destinoDaNotaNoDreno(resultado, op = {}) {
  const status = resultado?.status ?? null;
  if (SAEM_DA_FILA_NO_DRENO.has(status)) return { sai: true };
  if (status === "numero_reservado") {
    const falhasComNumero = (Number(op?.falhasComNumero) || 0) + 1;
    const anteriores = Array.isArray(op?.numerosReservados) ? op.numerosReservados : [];
    const numerosReservados = resultado?.numero != null ? [...anteriores, resultado.numero] : anteriores;
    if (falhasComNumero >= LIMITE_FALHAS_COM_NUMERO_RESERVADO) {
      return { sai: true, desistiu: true, falhasComNumero, numerosReservados };
    }
    return { sai: false, falhasComNumero, numerosReservados, marcar: { falhasComNumero, numerosReservados } };
  }
  return { sai: false };
}

const VENDA_OK = "A venda está registrada normalmente.";

/** Frase do servidor, limpa, terminada em ponto, ou vazia. */
function fraseDoServidor(detalhe) {
  const limpo = limparDetalheTecnico(detalhe);
  if (!limpo) return "";
  return /[.!?]$/.test(limpo) ? limpo : `${limpo}.`;
}

const juntar = (...partes) => partes.filter(Boolean).join(" ");

/** Nomes dos produtos sem imposto, sem repetir, na ordem em que vieram. */
export function produtosSemImposto(resultado) {
  const lista = Array.isArray(resultado?.cadastroFiscalPendente) ? resultado.cadastroFiscalPendente : [];
  const nomes = lista
    .map((p) => String(p?.xProd ?? p?.cProd ?? "").trim())
    .filter(Boolean);
  return [...new Set(nomes)];
}

/**
 * Traduz o resultado de `emitirDocumentoFiscal` para a linguagem do balcão.
 *
 * INVARIANTE: a venda NUNCA é apresentada como falha — ela já está registrada.
 * O que falha é a nota, e toda mensagem diz o que acontece a seguir.
 *
 * `motivo` é só o texto da SEFAZ (a janela mostra "Motivo informado pela
 * SEFAZ: ..."); o que vem do nosso servidor entra no `texto`.
 *
 * @param {{status?: string, detalhe?: string|null, naFila?: boolean, cStat?: string|null,
 *   xMotivo?: string|null, causa?: string, numero?: number|null,
 *   cadastroFiscalPendente?: Array<{xProd?: string}>}|null} resultado
 * @returns {{titulo: string, texto: string, motivo: string|null, automatico: boolean}}
 *   `automatico` = o sistema reenvia sozinho (a nota está na fila local).
 */
export function mensagemDesfechoNfce(resultado) {
  const status = resultado?.status ?? null;
  const naFila = !!resultado?.naFila;

  if (status === "rejeitada") {
    // T-3: a função manda cStat e xMotivo; o `detalhe` fica como reserva
    // para a resposta antiga.
    const recusa = traduzirRejeicao({ cStat: resultado?.cStat, xMotivo: resultado?.xMotivo ?? resultado?.detalhe });
    return { titulo: recusa.titulo, texto: juntar(VENDA_OK, recusa.oQueFazer), motivo: recusa.motivo, automatico: false };
  }

  if (status === "sem_chave") {
    return {
      titulo: "A emissão fiscal ainda não está configurada.",
      texto: "A venda está registrada normalmente. Peça ao responsável para concluir a configuração fiscal, depois disso a nota pode ser emitida.",
      motivo: null,
      automatico: false,
    };
  }

  // C4 da varredura de 2026-12-17 e C-13 do raio-x: cortesia não pede nota.
  // A frase diz o que aconteceu sem afirmar a regra fiscal, que ainda está
  // com o contador.
  if (status === "sem_valor") {
    return {
      titulo: "Esta venda não teve valor a pagar, e a nota não foi emitida.",
      texto: "A venda está registrada normalmente. Se a cortesia precisar de algum documento fiscal, o responsável confere com o contador.",
      motivo: null,
      automatico: false,
    };
  }

  // C-3, S-2 e T-9: certificado vencido ou recusado não é "emissão desligada".
  // A nota fica pendente no aparelho e sai sozinha quando o certificado for
  // trocado.
  if (status === "certificado") {
    return {
      titulo: "A nota não saiu: o certificado digital foi recusado.",
      texto: juntar(
        fraseDoServidor(resultado?.detalhe),
        naFila
          ? "A venda está registrada e a nota ficou pendente neste aparelho. Avise o responsável para enviar o certificado novo em Gestão, Configuração fiscal. Depois disso a nota sai sozinha."
          : "A venda está registrada normalmente. Avise o responsável para enviar o certificado novo em Gestão, Configuração fiscal.",
      ),
      motivo: null,
      automatico: naFila,
    };
  }

  if (status === "configuracao") {
    return {
      titulo: "A nota não saiu: o sistema não conseguiu usar a configuração fiscal.",
      texto: juntar(
        fraseDoServidor(resultado?.detalhe),
        naFila
          ? "A venda está registrada e a nota ficou pendente neste aparelho, o sistema tenta de novo sozinho. Se continuar, avise o responsável para conferir Gestão, Configuração fiscal."
          : "A venda está registrada normalmente. Avise o responsável para conferir Gestão, Configuração fiscal.",
      ),
      motivo: null,
      automatico: naFila,
    };
  }

  // T-1: o 422 da função lista os produtos sem imposto. Tentar de novo não
  // resolve, então não vai para a fila.
  if (status === "cadastro_fiscal") {
    const nomes = produtosSemImposto(resultado);
    return {
      titulo: "A nota não saiu: faltam os impostos de produtos desta venda.",
      texto: juntar(
        nomes.length ? `Faltam os impostos de: ${nomes.join(", ")}.` : "Falta o cadastro de impostos de algum produto desta venda.",
        VENDA_OK,
        "Avise o gerente para cadastrar em Gestão, Impostos e emitir a nota de novo em Gestão, Notas emitidas.",
      ),
      motivo: null,
      automatico: false,
    };
  }

  if (status === "sem_permissao") {
    return {
      titulo: "A nota não saiu: este acesso não emite nota fiscal.",
      texto: juntar(
        fraseDoServidor(resultado?.detalhe),
        VENDA_OK,
        "Peça ao gerente para emitir a nota em Gestão, Notas emitidas.",
      ),
      motivo: null,
      automatico: false,
    };
  }

  if (status === "venda_cancelada") {
    return {
      titulo: "A nota não foi emitida porque a venda foi cancelada.",
      texto: "Venda cancelada não tem nota. Nada precisa ser feito.",
      motivo: null,
      automatico: false,
    };
  }

  if (status === "em_andamento") {
    return {
      titulo: "A nota desta venda já está sendo emitida.",
      texto: "A venda está registrada. Aguarde um instante: o sistema confere sozinho se a nota saiu. Você pode seguir atendendo.",
      motivo: null,
      automatico: naFila,
    };
  }

  if (status === "venda_nao_gravada") {
    return {
      titulo: "A nota espera a venda chegar ao sistema.",
      texto: "A venda está registrada neste aparelho e ainda não subiu. A nota sai sozinha assim que a venda subir. Você pode seguir atendendo.",
      motivo: null,
      automatico: naFila,
    };
  }

  if (status === "nao_confere") {
    return {
      titulo: "A nota não saiu: ela não confere com a venda gravada.",
      texto: juntar(VENDA_OK, "Avise o gerente para conferir a venda e emitir a nota de novo em Gestão, Notas emitidas."),
      motivo: null,
      automatico: false,
    };
  }

  // T-11 e C-5: a falha depois de reservar o número. O número não volta, e o
  // gerente precisa inutilizá-lo se a nota não sair.
  if (status === "numero_reservado") {
    const n = Number(resultado?.numero);
    const numero = resultado?.numero != null && Number.isInteger(n) && n > 0 ? ` ${n}` : "";
    return {
      titulo: `A nota não saiu, e o número${numero} ficou reservado.`,
      texto: naFila
        ? "A venda está registrada. O sistema tenta de novo sozinho mais algumas vezes. Se a nota não sair, avise o gerente para conferir em Gestão, Notas emitidas e inutilizar o número que sobrou."
        : "A venda está registrada. O sistema parou de tentar para não gastar mais números. Avise o gerente para conferir em Gestão, Notas emitidas e inutilizar os números que sobraram.",
      motivo: null,
      automatico: naFila,
    };
  }

  if (status === "recusada") {
    return {
      titulo: "A nota não foi emitida.",
      texto: juntar(fraseDoServidor(resultado?.detalhe), VENDA_OK, "Avise o gerente para emitir a nota de novo em Gestão, Notas emitidas."),
      motivo: null,
      automatico: false,
    };
  }

  if (status === "sessao") {
    return {
      titulo: "A nota ainda não foi emitida: a sessão expirou.",
      texto: naFila
        ? "A venda está registrada e a nota ficou na fila: ela sai sozinha depois que alguém entrar de novo no sistema."
        : "A venda está registrada normalmente. Entre de novo no sistema e peça ao gerente para emitir a nota em Gestão, Notas emitidas.",
      motivo: null,
      automatico: naFila,
    };
  }

  if (status === "erro") {
    // T-11: a frase de conexão fica só para a falha de rede. O servidor que
    // respondeu com erro (5xx) tem a sua.
    const doServidor = resultado?.causa === "servidor";
    return {
      titulo: "A nota ainda não foi emitida.",
      texto: naFila
        ? (doServidor
          ? "A venda está registrada e a nota entrou na fila: o servidor da nota não respondeu agora, e o sistema tenta de novo sozinho em alguns minutos. Você pode seguir atendendo."
          : "A venda está registrada e a nota entrou na fila: o sistema tenta emitir sozinho assim que a conexão voltar. Você pode seguir atendendo.")
        : "A venda está registrada normalmente. Tente emitir a nota de novo em Gestão › Notas emitidas.",
      motivo: null, // erro técnico (rede/servidor) nunca vai para a tela
      automatico: naFila,
    };
  }

  // Sem status conhecido (ex.: venda sem item fiscal montável).
  return {
    titulo: "Esta venda não gerou nota fiscal.",
    texto: "A venda está registrada normalmente. Se precisar da nota, emita em Gestão › Notas emitidas.",
    motivo: null,
    automatico: false,
  };
}
