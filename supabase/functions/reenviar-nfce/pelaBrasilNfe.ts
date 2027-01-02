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
 * (`sefazDireta`), para essas notas nunca ficarem paradas.
 *
 * Ajuste 2 da revisão:
 *   - o envio guardado só é descartado quando o desfecho foi GRAVADO na nota
 *     (`atualizar` devolve se gravou). Gravação que falha mantém o envio, que é
 *     a prova de que existe nota do emissor esperando confirmação;
 *   - o envio guardado cuja nota não está mais pendente (o descarte falhou
 *     depois de gravar, ou a linha foi mudada no app) é conferido no emissor
 *     só consultando, sem reivindicar e sem mandar de novo: autorizada ou
 *     cancelada lá volta para a linha e o envio sai; rejeitada ou não
 *     encontrada lá descarta o envio, desde que a linha não diga que a nota
 *     vale; em processamento continua esperando;
 *   - com a Sefaz direta, as linhas pendentes do emissor sem envio guardado
 *     também são consultadas, como no emissor.
 *
 * Ajuste 3 da revisão:
 *   - gravar só conta com exatamente uma linha atingida
 *     (atualizarLinhaDaNota pede a linha de volta): o UPDATE sem erro que
 *     não atinge nada (RLS pelo papel do JWT, linha apagada, id trocado no
 *     app) mantém o envio guardado;
 *   - envio guardado cuja linha não existe mais pelo id é só consultado e
 *     conta como falha, sem descartar;
 *   - a autorizada sem XML ou sem QR é completada (consulta pela chave com
 *     os arquivos e, se faltar, o QR montado com o CSC do cofre).
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  carregarTokenDoProvedor,
  descartarEnvioDoProvedor,
  lerEnviosDoProvedor,
  provedorFiscalDoServidor,
  type EnvioGuardado,
} from "../_shared/credenciaisFiscais.ts";
import { conciliarNotaPendente, type MontarQr } from "../_shared/provedorFiscal.ts";
import {
  identificadorInterno,
  linhaDaNotaPeloProvedor,
} from "../../../src/features/fiscal/regras/provedores/brasilNfe.js";

type Cliente = ReturnType<typeof createClient>;

/**
 * Atualiza a linha da nota pelo id. RLS garante que só a linha do tenant
 * muda. Devolve se gravou: o caminho do emissor só descarta o envio guardado
 * quando a nota foi gravada (ajuste 2 da revisão da rodada 240).
 */
export async function atualizarLinhaDaNota(
  supabase: Cliente,
  id: string,
  patch: Record<string, unknown>,
): Promise<boolean> {
  // Ajuste 3 da revisão: a linha volta no .select('id'); sem erro e sem
  // linha (RLS filtrando, linha apagada, id trocado) não é gravado.
  const { data, error } = await supabase.from("nfce_emitidas").update(patch).eq("id", id).select("id");
  if (error) {
    // Sem segredo: só o id (não é sensível) e o texto do erro.
    console.error(`reenviar-nfce: update falhou (id ${id}): ${error.message}`);
    return false;
  }
  const linhas = Array.isArray(data) ? data.length : 0;
  if (linhas !== 1) console.error(`reenviar-nfce: update atingiu ${linhas} linhas (id ${id})`);
  return linhas === 1;
}

export async function reenviarPelaBrasilNfe(p: {
  supabase: Cliente;
  config: Record<string, unknown>;
  limite: number;
  reivindicar: (s: Cliente, id: string) => Promise<boolean>;
  /** Grava o desfecho na linha; devolve se gravou. */
  atualizar: (s: Cliente, id: string, patch: Record<string, unknown>) => Promise<boolean>;
  /** Sefaz direta: só as notas do emissor esperando confirmação; sem nenhuma, devolve null. */
  sefazDireta?: boolean;
  /** Ajuste 3: monta o QR da autorizada que veio sem XML (CSC do cofre). */
  montarQr?: MontarQr;
}): Promise<{ status: number; corpo: Record<string, unknown> } | null> {
  const { supabase, config, montarQr } = p;
  const tenantId = String(config.tenant_id);

  const guardados = await lerEnviosDoProvedor(tenantId, null, p.limite);
  const comEnvio = new Set(guardados.map((g) => g.notaId));

  const { data: pendentes, error: filaError } = await supabase
    .from("nfce_emitidas")
    .select("id, chave, venda_id, numero, serie, tp_amb, dh_emi, v_nf, tentativas")
    .eq("status", "pendente")
    .eq("provedor", "brasilnfe")
    .order("created_at", { ascending: true })
    .limit(p.limite);
  // Banco ainda sem a coluna provedor (função publicada antes da migration):
  // não há linha do emissor.
  if (filaError && filaError.code !== "42703") {
    console.error("[reenviar-nfce/provedor] ler a fila:", filaError.code ?? "");
    return { status: 500, corpo: { error: "Falha ao ler a fila de notas pendentes." } };
  }
  const linhas = (pendentes ?? []) as Array<Record<string, unknown>>;
  const semEnvio = linhas.filter((l) => !comEnvio.has(String(l.id)));
  if (p.sefazDireta && guardados.length === 0 && semEnvio.length === 0) return null;

  // A situação de hoje da nota de cada envio guardado (a fila acima é só um
  // lote das pendentes e pode não trazer a nota de um envio).
  const situacao = new Map<string, Record<string, unknown>>();
  if (guardados.length > 0) {
    const { data: dasGuardadas, error: sitError } = await supabase
      .from("nfce_emitidas")
      .select("id, status, chave, tentativas")
      .in("id", guardados.map((g) => g.notaId));
    if (sitError) {
      console.error("[reenviar-nfce/provedor] ler as notas dos envios guardados:", sitError.code ?? "");
      return { status: 500, corpo: { error: "Falha ao ler a fila de notas pendentes." } };
    }
    for (const l of (dasGuardadas ?? []) as Array<Record<string, unknown>>) situacao.set(String(l.id), l);
  }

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
      const atual = situacao.get(g.notaId);
      const base = {
        tenantId, vendaId: g.vendaId, numero: g.numero, serie: g.serie, tpAmb: g.tpAmb, dhEmi: g.dhEmi, vNF: g.vNF,
        chaveLocal: g.chave, tentativas: (Number(atual?.tentativas) || 0) + 1,
      };
      if (atual?.status !== "pendente") {
        await conferirEnvioSemNotaPendente({
          supabase, atualizar: p.atualizar, tenantId, emissor: emissor!, token: cadastro!.token!, g, atual, base, resumo, montarQr,
        });
        continue;
      }
      if (!(await p.reivindicar(supabase, g.notaId))) {
        resumo.travadas += 1;
        continue;
      }
      const r = await conciliarNotaPendente({
        provedor: emissor!, token: cadastro!.token!, identificadorInterno: g.identificadorInterno, envio: g.envio, tpAmb: g.tpAmb,
        montarQr,
      });
      const nova = linhaDaNotaPeloProvedor(r.desfecho, { ...base, motivo: r.erro ?? undefined });
      const { tenant_id: _t, venda_id: _v, ...patch } = nova;
      const gravou = await p.atualizar(supabase, g.notaId, { ...patch, updated_at: new Date().toISOString() });
      if (!gravou) {
        // O envio fica: sem ele, nada mais mostraria que esta venda tem nota
        // no emissor, e a Sefaz poderia emitir outra por cima.
        resumo.falhas += 1;
        continue;
      }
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
        montarQr,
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
      if (!(await p.atualizar(supabase, String(linha.id), { ...patch, updated_at: new Date().toISOString() }))) {
        resumo.falhas += 1;
        continue;
      }
      contar(nova.status);
    } catch (e) {
      resumo.falhas += 1;
      console.error(`reenviar-nfce/provedor: falha na linha (chave ${linha.chave}): ${String((e as Error)?.name ?? "erro")}`);
    }
  }
  return { status: 200, corpo: resumo };
}

/**
 * Envio guardado cuja nota não está mais pendente (ajuste 2 da revisão). Só
 * consulta (envio null, pelo número), sem reivindicar e sem mandar de novo:
 *   - autorizada ou cancelada no emissor: a linha que ainda não diz isso
 *     volta a ser a do emissor, e o envio sai quando gravou;
 *   - rejeitada ou não encontrada no emissor: não há nota valendo lá; o envio
 *     sai, a não ser que a linha diga que a nota vale (aí não se mexe em
 *     nada, é caso para o suporte);
 *   - em processamento ou consulta que falha: o envio continua esperando.
 * Linha que não existe mais pelo id (apagada pelo app, ou o id trocado),
 * qualquer que seja a resposta do emissor, conta como falha e o envio fica
 * (ajuste 3 da revisão): não há onde gravar, e é o envio que mostra que a
 * venda tem nota no emissor. Fica para o suporte.
 */
async function conferirEnvioSemNotaPendente(p: {
  supabase: Cliente;
  atualizar: (s: Cliente, id: string, patch: Record<string, unknown>) => Promise<boolean>;
  tenantId: string;
  emissor: NonNullable<ReturnType<typeof provedorFiscalDoServidor>>;
  token: string;
  g: EnvioGuardado;
  atual: Record<string, unknown> | undefined;
  base: Parameters<typeof linhaDaNotaPeloProvedor>[1];
  resumo: { autorizadas: number; rejeitadas: number; aindaPendentes: number; falhas: number };
  montarQr?: MontarQr;
}): Promise<void> {
  const { g, atual, resumo } = p;
  const r = await conciliarNotaPendente({
    provedor: p.emissor, token: p.token, identificadorInterno: g.identificadorInterno, envio: null, numero: g.numero, tpAmb: g.tpAmb,
    montarQr: p.montarQr,
  });
  const status = r.desfecho.status;
  if (!atual) {
    resumo.falhas += 1;
    console.error(`reenviar-nfce/provedor: a nota ${g.notaId} do envio guardado não existe mais pelo id (emissor: ${status}); fica para o suporte`);
    return;
  }
  if (status === "pendente") {
    resumo.aindaPendentes += 1;
    return;
  }
  const valeNaLinha = atual?.status === "autorizada" || atual?.status === "cancelada";
  if (status === "autorizada" && atual.status === "cancelada") {
    // Cancelada na linha e autorizada no emissor: o cancelamento pode ainda
    // estar correndo, ou a linha foi mudada no app. O envio fica, como na
    // emissão; descartá-lo deixaria a venda sair com outra nota.
    resumo.falhas += 1;
    console.error(`reenviar-nfce/provedor: a nota ${g.notaId} está cancelada na linha e autorizada no emissor; fica para o suporte`);
    return;
  }
  if (status === "autorizada" || status === "cancelada") {
    // Linha já fechada (autorizada, ou cancelada depois de autorizada): nada a gravar.
    const jaFechada = atual.status === status || atual.status === "cancelada";
    if (!jaFechada) {
      const { tenant_id: _t, venda_id: _v, ...patch } = linhaDaNotaPeloProvedor(r.desfecho, p.base);
      if (!(await p.atualizar(p.supabase, g.notaId, { ...patch, updated_at: new Date().toISOString() }))) {
        resumo.falhas += 1;
        return;
      }
      if (status === "autorizada") resumo.autorizadas += 1;
    }
    await descartarEnvioDoProvedor(p.tenantId, g.notaId);
    return;
  }
  if (valeNaLinha) {
    resumo.falhas += 1;
    console.error(`reenviar-nfce/provedor: a nota ${g.notaId} vale na linha e não no emissor; fica para o suporte`);
    return;
  }
  await descartarEnvioDoProvedor(p.tenantId, g.notaId);
}
