/**
 * inutilizar-nfce pelo EMISSOR DE NOTAS (Brasil NFe), rodada 240.
 *
 * Entra quando o estabelecimento emite pela Brasil NFe. As conferências de
 * antes (papel admin, faixa, justificativa, só números já pulados) já foram
 * feitas por quem chama; aqui só muda quem leva o pedido: InutilizarNumeracao
 * no emissor. O desfecho é o mesmo decidirDesfechoInutilizacao, e o registro
 * em nfce_inutilizacoes é o mesmo do caminho direto. O emissor não recebe o
 * ano: inutiliza no ano corrente.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { carregarTokenDoProvedor, provedorFiscalDoServidor } from "../_shared/credenciaisFiscais.ts";
import { mensagemDeFalha } from "../_shared/provedorFiscal.ts";
import { decidirDesfechoInutilizacao } from "../../../src/features/fiscal/regras/nfceInutilizacao.js";
import {
  inutilizacaoInterpretada,
  montarInutilizacao,
} from "../../../src/features/fiscal/regras/provedores/brasilNfe.js";

type Cliente = ReturnType<typeof createClient>;

export async function inutilizarPelaBrasilNfe(p: {
  supabase: Cliente;
  tenantId: string;
  serie: number;
  nNFIni: number;
  nNFFin: number;
  ano: unknown;
  justificativa: string;
  tpAmb: 1 | 2;
  json: (body: unknown, status?: number) => Response;
}): Promise<Response> {
  const { supabase, json } = p;
  const anoAtual = Number(String(new Date().getFullYear()).slice(-2));
  const anoPedido = p.ano != null ? Number(String(p.ano).replace(/\D/g, "").slice(-2)) : anoAtual;
  if (anoPedido !== anoAtual) {
    return json({ error: "Pelo emissor de notas só dá para inutilizar números do ano corrente." }, 400);
  }

  const emissor = provedorFiscalDoServidor();
  const cadastro = await carregarTokenDoProvedor(p.tenantId);
  if (!emissor || !cadastro?.token) {
    return json({
      error: "Este estabelecimento não está cadastrado no emissor de notas. O dono cadastra em Configuração fiscal, Emissor de notas.",
      motivo: "provedor_sem_cadastro",
    }, 412);
  }

  const envio = montarInutilizacao({
    serie: p.serie, nNFIni: p.nNFIni, nNFFin: p.nNFFin, justificativa: p.justificativa, tpAmb: p.tpAmb,
  });
  let retornoInterpretado = null;
  let erroTransmissao: string | null = null;
  try {
    retornoInterpretado = inutilizacaoInterpretada(await emissor.inutilizarNumeracao(cadastro.token, envio));
  } catch (e) {
    erroTransmissao = mensagemDeFalha(e);
  }
  const desfecho = decidirDesfechoInutilizacao({ retornoInterpretado, erroTransmissao });

  const { error: insError } = await supabase
    .from("nfce_inutilizacoes")
    .insert({
      serie: p.serie,
      nnf_ini: p.nNFIni,
      nnf_fin: p.nNFFin,
      ano: anoAtual,
      justificativa: p.justificativa,
      tp_amb: p.tpAmb,
      status: desfecho.status,
      protocolo: desfecho.protocolo,
      c_stat: desfecho.cStat,
      x_motivo: desfecho.xMotivo,
      xml: desfecho.procInutNFe,
    });
  if (insError) {
    console.error(`inutilizar-nfce/provedor: insert falhou (série ${p.serie} faixa ${p.nNFIni}-${p.nNFFin}): ${insError.code ?? ""}`);
    if (desfecho.homologada) {
      return json({ error: "Inutilização homologada na SEFAZ, mas falhou ao gravar localmente." }, 500);
    }
  }

  return json({
    status: desfecho.status,
    cStat: desfecho.cStat,
    xMotivo: desfecho.xMotivo,
    detalhe: desfecho.motivo,
  }, 200);
}
