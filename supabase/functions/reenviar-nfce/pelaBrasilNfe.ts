/**
 * reenviar-nfce pelo EMISSOR DE NOTAS (Brasil NFe), rodada 240.
 *
 * Entra só quando tenant_fiscal_config.provedor = 'brasilnfe'. Para cada nota
 * pendente que saiu pelo emissor, CONSULTA pelo IdentificadorInterno
 * (estabelecimento + venda) antes de qualquer reenvio, para nunca duplicar:
 * autorizada no emissor fecha a nota com o XML autorizado; não encontrada
 * manda o MESMO envio guardado (mesmo número); em processamento, ou consulta
 * que falha, continua pendente. Mesma trava por linha (reenvio_em_andamento)
 * e o mesmo resumo do caminho direto.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { carregarTokenDoProvedor, provedorFiscalDoServidor } from "../_shared/credenciaisFiscais.ts";
import { conciliarNotaPendente } from "../_shared/provedorFiscal.ts";
import {
  identificadorInterno,
  linhaDaNotaPeloProvedor,
} from "../../../src/features/fiscal/regras/provedores/brasilNfe.js";

type Cliente = ReturnType<typeof createClient>;

export async function reenviarPelaBrasilNfe(p: {
  supabase: Cliente;
  config: Record<string, unknown>;
  limite: number;
  reivindicar: (s: Cliente, id: string) => Promise<boolean>;
  atualizar: (s: Cliente, id: string, patch: Record<string, unknown>) => Promise<void>;
}): Promise<{ status: number; corpo: Record<string, unknown> }> {
  const { supabase, config } = p;
  const tenantId = String(config.tenant_id);

  const { data: pendentes, error: filaError } = await supabase
    .from("nfce_emitidas")
    .select("id, chave, venda_id, numero, serie, tp_amb, dh_emi, v_nf, envio_provedor, tentativas")
    .eq("status", "pendente")
    .eq("provedor", "brasilnfe")
    .order("created_at", { ascending: true })
    .limit(p.limite);
  if (filaError) {
    console.error("[reenviar-nfce/provedor] ler a fila:", filaError.code ?? "");
    return { status: 500, corpo: { error: "Falha ao ler a fila de notas pendentes." } };
  }

  const emissor = provedorFiscalDoServidor();
  const cadastro = await carregarTokenDoProvedor(tenantId);
  const segredosProntos = Boolean(emissor && cadastro?.token && cadastro.situacao === "cadastrada");
  const resumo = {
    processadas: 0, autorizadas: 0, rejeitadas: 0, aindaPendentes: 0, falhas: 0,
    travadas: 0,
    total: pendentes?.length ?? 0,
    segredosProntos,
  };

  for (const linha of (pendentes ?? []) as Array<Record<string, unknown>>) {
    resumo.processadas += 1;
    try {
      if (!segredosProntos) {
        resumo.aindaPendentes += 1;
        continue;
      }
      if (!linha.venda_id) {
        resumo.falhas += 1;
        continue;
      }
      if (!(await p.reivindicar(supabase, String(linha.id)))) {
        resumo.travadas += 1;
        continue;
      }
      const tpAmb = Number(linha.tp_amb) === 1 ? 1 : 2;
      const envio = (linha.envio_provedor as Record<string, unknown> | null) ?? null;
      const r = await conciliarNotaPendente({
        provedor: emissor!,
        token: cadastro!.token!,
        identificadorInterno: identificadorInterno(tenantId, String(linha.venda_id)),
        envio,
        tpAmb,
      });
      const nova = linhaDaNotaPeloProvedor(r.desfecho, {
        tenantId,
        vendaId: String(linha.venda_id),
        numero: Number(linha.numero),
        serie: linha.serie == null ? null : Number(linha.serie),
        tpAmb,
        dhEmi: String(linha.dh_emi),
        vNF: linha.v_nf == null ? null : Number(linha.v_nf),
        chaveLocal: String(linha.chave),
        envio: envio ?? undefined,
        motivo: r.erro ?? undefined,
        tentativas: (Number(linha.tentativas) || 0) + 1,
      });
      const { tenant_id: _t, venda_id: _v, ...patch } = nova;
      await p.atualizar(supabase, String(linha.id), { ...patch, updated_at: new Date().toISOString() });
      if (nova.status === "autorizada") resumo.autorizadas += 1;
      else if (nova.status === "pendente") resumo.aindaPendentes += 1;
      else resumo.rejeitadas += 1;
    } catch (e) {
      resumo.falhas += 1;
      console.error(`reenviar-nfce/provedor: falha na linha (chave ${linha.chave}): ${String((e as Error)?.name ?? "erro")}`);
    }
  }
  return { status: 200, corpo: resumo };
}
