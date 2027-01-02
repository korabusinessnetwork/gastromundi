/**
 * cancelar-nfce pelo EMISSOR DE NOTAS (Brasil NFe), rodada 240.
 *
 * Entra quando o estabelecimento emite pela Brasil NFe E a nota saiu por ela
 * (nfce_emitidas.provedor = 'brasilnfe'); a nota que saiu direto na Sefaz
 * continua sendo cancelada pelo caminho direto. Mesmas conferências de antes
 * (papel, nota autorizada, protocolo, prazo) já foram feitas por quem chama;
 * aqui só muda quem leva o evento: CancelarNotaFiscal no emissor. O desfecho
 * é o mesmo decidirDesfechoCancelamento do caminho direto.
 *
 * Ajuste 1 da revisão: quando o cancelamento não dá desfecho claro (falha de
 * transmissão, evento "aguardando processamento" ou a duplicidade de evento
 * 573 de uma nova tentativa), a nota é CONSULTADA pela chave; se o emissor
 * diz que ela está cancelada, ela fica cancelada aqui também.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { carregarTokenDoProvedor, provedorFiscalDoServidor } from "../_shared/credenciaisFiscais.ts";
import { mensagemDeFalha } from "../_shared/provedorFiscal.ts";
import { decidirDesfechoCancelamento } from "../../../src/features/fiscal/regras/nfceEventoCancelamento.js";
import {
  cancelamentoInterpretado,
  cancelamentoPrecisaConsulta,
  lerConsultaNota,
  montarCancelamento,
} from "../../../src/features/fiscal/regras/provedores/brasilNfe.js";

type Cliente = ReturnType<typeof createClient>;

export async function cancelarPelaBrasilNfe(p: {
  supabase: Cliente;
  tenantId: string;
  nota: { id: string; protocolo: string };
  chave: string;
  justificativa: string;
  tpAmb: 1 | 2;
  json: (body: unknown, status?: number) => Response;
}): Promise<Response> {
  const { supabase, json } = p;
  const emissor = provedorFiscalDoServidor();
  const cadastro = await carregarTokenDoProvedor(p.tenantId);
  if (!emissor || !cadastro?.token) {
    return json({
      error: "Este estabelecimento não está cadastrado no emissor de notas. O dono cadastra em Configuração fiscal, Emissor de notas.",
      motivo: "provedor_sem_cadastro",
    }, 412);
  }

  const envio = montarCancelamento({ chave: p.chave, protocolo: p.nota.protocolo, justificativa: p.justificativa, tpAmb: p.tpAmb });
  let retornoInterpretado = null;
  let retornoBruto: Record<string, unknown> | null = null;
  let erroTransmissao: string | null = null;
  try {
    retornoBruto = await emissor.cancelarNfce(cadastro.token, envio);
    retornoInterpretado = cancelamentoInterpretado(retornoBruto);
  } catch (e) {
    erroTransmissao = mensagemDeFalha(e);
  }
  let desfecho = decidirDesfechoCancelamento({ retornoInterpretado, erroTransmissao });

  if (!desfecho.cancelada && cancelamentoPrecisaConsulta(retornoBruto, erroTransmissao)) {
    try {
      const consulta = lerConsultaNota(await emissor.consultarNfce(cadastro.token, {
        Chave: p.chave, TipoAmbiente: p.tpAmb, ModeloDocumento: 65, RetornarArquivos: false,
      }));
      if (consulta.status === "cancelada") {
        desfecho = {
          ...desfecho,
          status: "cancelada",
          cancelada: true,
          motivo: null,
          cStat: consulta.cStat ?? desfecho.cStat,
          xMotivo: consulta.xMotivo ?? "Cancelamento confirmado na consulta ao emissor de notas.",
        };
      }
    } catch {
      // Consulta que falha deixa como estava: o gerente tenta de novo.
    }
  }

  if (desfecho.cancelada) {
    const { error: upError } = await supabase
      .from("nfce_emitidas")
      .update({
        status: "cancelada",
        c_stat: desfecho.cStat,
        x_motivo: desfecho.xMotivo,
        cancelada_em: new Date().toISOString(),
        justificativa_cancelamento: p.justificativa,
        protocolo_cancelamento: desfecho.protocoloEvento,
        xml_evento: desfecho.procEventoNFe,
        updated_at: new Date().toISOString(),
      })
      .eq("id", p.nota.id);
    if (upError) {
      console.error(`cancelar-nfce/provedor: update falhou (chave ${p.chave}): ${upError.code ?? ""}`);
      return json({ error: "Cancelamento registrado na SEFAZ, mas falhou ao gravar localmente." }, 500);
    }
    return json({ status: "cancelada", cStat: desfecho.cStat, xMotivo: desfecho.xMotivo }, 200);
  }

  return json({
    status: "autorizada",
    cStat: desfecho.cStat,
    xMotivo: desfecho.xMotivo,
    detalhe: desfecho.motivo,
  }, 200);
}
