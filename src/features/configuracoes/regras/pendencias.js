// O que falta configurar no estabelecimento (pedido do dono, 2026-12-05):
// "tudo que tem que ser configurado tem que ter nessa abinha de notificação".
//
// Função PURA: recebe o que já foi lido (configuração fiscal, ficha do
// certificado, mapa do Radar, produtos) e devolve a lista, na ordem em que o
// dono deve resolver, cada item com o endereço da tela que resolve. Um assunto
// novo entra aqui como mais um bloco, sem mexer na tela.

import { oQueFaltaParaEmitir } from "@/features/fiscal/regras/preenchimentoFiscal";
import { radarConfigurado } from "@/features/comandas/regras/painelGarcom";

const TELA_FISCAL = "/app/fiscal";
const TELA_RADAR = "/app/configuracoes?aba=categorias";

/** Papéis que veem e resolvem pendência de configuração. */
export function vePendencias(papel) {
  return papel === "admin" || papel === "gerente";
}

/**
 * @param {object} p
 * @param {boolean} [p.notaFiscalContratada] - o plano tem emissão de nota
 * @param {{carregou: boolean, config: object|null, ficha: object|null}} [p.fiscal]
 * @param {Record<string,string>} [p.categoriaGrupo] - mapa do Radar
 * @param {Array<object>} [p.produtos]
 * @returns {Array<{chave:string, assunto:string, titulo:string, texto:string, destino:string}>}
 */
export function montarPendenciasDeConfiguracao({ notaFiscalContratada = false, fiscal = null, categoriaGrupo = {}, produtos = [] } = {}) {
  const lista = [];

  // ── Nota fiscal ── só cobra quem contratou a emissão, e só depois de ler:
  // leitura que falhou não vira "falta tudo".
  if (notaFiscalContratada && fiscal?.carregou) {
    const ficha = fiscal.ficha ?? null;
    const falta = oQueFaltaParaEmitir(fiscal.config, ficha ? { tem_certificado: true, tem_csc: !!ficha.tem_csc } : null);
    const titulos = {
      certificado: "Enviar o certificado digital",
      ie: "Informar a Inscrição Estadual",
      csc: "Informar o CSC da Sefaz",
      dados: "Conferir os dados da empresa",
      sefaz: "Endereços da Sefaz do seu estado",
    };
    for (const f of falta) {
      lista.push({ chave: `fiscal-${f.chave}`, assunto: "Nota fiscal", titulo: titulos[f.chave] ?? "Configuração fiscal", texto: f.texto, destino: TELA_FISCAL });
    }
    if (falta.length === 0 && !fiscal.config?.ativo) {
      lista.push({
        chave: "fiscal-ligar", assunto: "Nota fiscal", titulo: "Ligar a emissão de nota fiscal",
        texto: "Está tudo preenchido. Falta ligar a emissão, depois de uma nota de teste dar certo.",
        destino: TELA_FISCAL,
      });
    }
  }

  // ── Radar de oportunidades ──
  const radar = radarConfigurado(categoriaGrupo, produtos);
  if (!radar.pronto) {
    lista.push({
      chave: "radar", assunto: "Radar de oportunidades",
      titulo: `Dizer o que é ${radar.falta.join(" e o que é ")} no cardápio`,
      texto: "Ligue cada categoria a comida, bebida, café ou sobremesa. Sem isso o Palm não sugere ao garçom a venda que falta.",
      destino: TELA_RADAR,
    });
  }

  return lista;
}
