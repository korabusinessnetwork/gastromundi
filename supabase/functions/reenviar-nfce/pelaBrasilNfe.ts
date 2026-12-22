/**
 * reenviar-nfce pelo EMISSOR DE NOTAS (Brasil NFe), rodada 240.
 *
 * Para cada nota do emissor esperando confirmação, CONSULTA pelo
 * IdentificadorInterno (estabelecimento + venda) antes de qualquer reenvio,
 * para nunca duplicar: autorizada no emissor fecha a nota com o XML
 * autorizado; não encontrada manda o MESMO envio guardado (mesmo número); em
 * processamento, ou consulta que falha, continua pendente. Mesma trava por
 * linha (reenvio_em_andamento) e o mesmo resumo do caminho direto.
 *
 * Ajuste 1 da revisão: o envio que pode ir de novo ao emissor é só o que o
 * servidor guardou em nfce_envio_provedor (o caixa grava em nfce_emitidas
 * pelo app, e o que está lá não vai ao emissor). Linha pendente do emissor
 * sem envio guardado é só consultada. E a fila do emissor também é
 * conciliada quando o estabelecimento voltou para a Sefaz direta
 * (`soGuardadas`), para essas notas nunca ficarem paradas.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  carregarTokenDoProvedor,
  descartarEnvioDoProvedor,
  lerEnviosDoProvedor,
  provedorFiscalDoServidor,
} from "../_shared/credenciaisFiscais.ts";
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
  /** Sefaz direta: só as notas com envio guardado; sem nenhuma, devolve null. */
  soGuardadas?: boolean;
}): Promise<{ status: number; corpo: Record<string, unknown> } | null> {
  const { supabase, config } = p;
  const tenantId = String(config.tenant_id);

  const guardados = await lerEnviosDoProvedor(tenantId, null, p.limite);
  if (p.soGuardadas && guardados.length === 0) return null;
  const comEnvio = new Set(guardados.map((g) => g.notaId));

  const { data: pendentes, error: filaError } = await supabase
    .from("nfce_emitidas")
    .select("id, chave, venda_id, numero, serie, tp_amb, dh_emi, v_nf, tentativas")
    .eq("status", "pendente")
    .eq("provedor", "brasilnfe")
    .order("created_at", { ascending: true })
    .limit(p.limite);
  if (filaError) {
    console.error("[reenviar-nfce/provedor] ler a fila:", filaError.code ?? "");
    return { status: 500, corpo: { error: "Falha ao ler a fila de notas pendentes." } };
  }
  const linhas = (pendentes ?? []) as Array<Record<string, unknown>>;
  const semEnvio = p.soGuardadas ? [] : linhas.filter((l) => !comEnvio.has(String(l.id)));

  const emissor = provedorFiscalDoServidor();
  const cadastro = emissor ? await carregarTokenDoProvedor(tenantId) : null;
  // Para conciliar basta o token: a nota já foi para este cadastro.
  const segredosProntos = Boolean(emissor && cadastro?.token);
  const resumo = {
    processadas: 0, autorizadas: 0, rejeitadas: 0, aindaPendentes: 0, falhas: 0,
    travadas: 0,
    total: guardados.length + semEnvio.length,
    segredosProntos,
  };
  const contar = (status: unknown) => {
    if (status === "autorizada") resumo.autorizadas += 1;
    else if (status === "pendente") resumo.aindaPendentes += 1;
    else resumo.rejeitadas += 1;
  };

  // ── As notas com envio guardado pelo servidor ────────────────────────
  for (const g of guardados) {
    resumo.processadas += 1;
    try {
      if (!segredosProntos) {
        resumo.aindaPendentes += 1;
        continue;
      }
      if (!(await p.reivindicar(supabase, g.notaId))) {
        resumo.travadas += 1;
        continue;
      }
      const atual = linhas.find((l) => String(l.id) === g.notaId);
      const r = await conciliarNotaPendente({
        provedor: emissor!, token: cadastro!.token!, identificadorInterno: g.identificadorInterno, envio: g.envio, tpAmb: g.tpAmb,
      });
      const nova = linhaDaNotaPeloProvedor(r.desfecho, {
        tenantId, vendaId: g.vendaId, numero: g.numero, serie: g.serie, tpAmb: g.tpAmb, dhEmi: g.dhEmi, vNF: g.vNF,
        chaveLocal: g.chave, motivo: r.erro ?? undefined, tentativas: (Number(atual?.tentativas) || 0) + 1,
      });
      const { tenant_id: _t, venda_id: _v, ...patch } = nova;
      await p.atualizar(supabase, g.notaId, { ...patch, updated_at: new Date().toISOString() });
      if (nova.status !== "pendente") await descartarEnvioDoProvedor(tenantId, g.notaId);
      contar(nova.status);
    } catch (e) {
      resumo.falhas += 1;
      console.error(`reenviar-nfce/provedor: falha na nota ${g.notaId}: ${String((e as Error)?.name ?? "erro")}`);
    }
  }

  // ── Linhas pendentes do emissor sem envio guardado: só consulta ──────
  for (const linha of semEnvio) {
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
      const r = await conciliarNotaPendente({
        provedor: emissor!,
        token: cadastro!.token!,
        identificadorInterno: identificadorInterno(tenantId, String(linha.venda_id)),
        envio: null,
        numero: Number(linha.numero),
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
        motivo: r.erro ?? undefined,
        tentativas: (Number(linha.tentativas) || 0) + 1,
      });
      const { tenant_id: _t, venda_id: _v, ...patch } = nova;
      await p.atualizar(supabase, String(linha.id), { ...patch, updated_at: new Date().toISOString() });
      contar(nova.status);
    } catch (e) {
      resumo.falhas += 1;
      console.error(`reenviar-nfce/provedor: falha na linha (chave ${linha.chave}): ${String((e as Error)?.name ?? "erro")}`);
    }
  }
  return { status: 200, corpo: resumo };
}
