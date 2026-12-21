// O que falta configurar no estabelecimento (pedido do dono, 2026-12-05):
// "tudo que tem que ser configurado tem que ter nessa abinha de notificação".
//
// Função PURA: recebe o que já foi lido (configuração fiscal, ficha do
// certificado, mapa do Radar, produtos) e devolve a lista, na ordem em que o
// dono deve resolver, cada item com o endereço da tela que resolve. Um assunto
// novo entra aqui como mais um bloco, sem mexer na tela.

import { oQueFaltaParaEmitir, certificadoDaFicha, situacaoDoCertificadoNaNota } from "@/features/fiscal/regras/preenchimentoFiscal";
import { radarConfigurado } from "@/features/comandas/regras/painelGarcom";

const TELA_FISCAL = "/app/fiscal";
const TELA_IMPOSTOS = "/app/admin";
const TELA_RADAR = "/app/configuracoes?aba=categorias";

/** Papéis que veem e resolvem pendência de configuração. */
export function vePendencias(papel) {
  return papel === "admin" || papel === "gerente";
}

/**
 * @param {object} p
 * @param {{carregou: boolean, config: object|null, ficha: object|null, produtos?: {prontos:number, total:number}|null}} [p.fiscal]
 *   produtos: quantos produtos que vão na nota têm imposto pronto (ausente se a leitura falhou)
 * @param {Record<string,string>} [p.categoriaGrupo] - mapa do Radar
 * @param {Array<object>} [p.produtos]
 * @param {Date} [p.agora]
 * @returns {Array<{chave:string, assunto:string, titulo:string, texto:string, destino:string}>}
 */
export function montarPendenciasDeConfiguracao({ fiscal = null, categoriaGrupo = {}, produtos = [], agora = new Date() } = {}) {
  const lista = [];

  // ── Nota fiscal ── decisão 054: a NFC-e está no pacote e o adicional `nfe`
  // sai do caminho. Cobra quem começou a configurar a nota (tem configuração
  // ou certificado), e só depois de ler: leitura que falhou não vira "falta tudo".
  const comecou = !!(fiscal?.config || fiscal?.ficha);
  if (fiscal?.carregou && comecou) {
    const ficha = fiscal.ficha ?? null;
    const falta = oQueFaltaParaEmitir(fiscal.config, certificadoDaFicha(ficha), { agora, produtos: fiscal.produtos ?? undefined });
    const cert = situacaoDoCertificadoNaNota(ficha, agora);
    const titulos = {
      certificado: cert.tipo === "vencido" ? "Renovar o certificado digital" : "Enviar o certificado digital",
      ie: "Informar a Inscrição Estadual",
      csc: "Informar o CSC da Sefaz",
      dados: "Conferir os dados da empresa",
      sefaz: "Endereços da Sefaz do seu estado",
      produtos: "Cadastrar os impostos dos produtos",
    };
    for (const f of falta) {
      if (f.chave === "produtos") {
        const p = fiscal.produtos;
        lista.push({
          chave: "fiscal-produtos", assunto: "Nota fiscal", titulo: titulos.produtos,
          texto: `${p.prontos} de ${p.total} produtos têm NCM, CFOP e a situação do ICMS. A venda dos outros sai sem nota. Cadastre em Gestão, Impostos.`,
          destino: TELA_IMPOSTOS,
        });
        continue;
      }
      lista.push({ chave: `fiscal-${f.chave}`, assunto: "Nota fiscal", titulo: titulos[f.chave] ?? "Configuração fiscal", texto: f.texto, destino: TELA_FISCAL });
    }
    // S-8: o aviso vem antes de a nota parar, não só no Painel.
    if (cert.tipo === "vence_logo") {
      lista.push({
        chave: "fiscal-certificado-vence", assunto: "Nota fiscal", titulo: "Renovar o certificado digital",
        texto: `O certificado digital vence em ${cert.data}. Renove com a certificadora e envie o novo antes, para a nota não parar.`,
        destino: TELA_FISCAL,
      });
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
