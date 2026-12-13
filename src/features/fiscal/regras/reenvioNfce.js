// Reenvio das NFC-e que ficaram pendentes (contingência ou SEFAZ fora do ar).
// M-02 da revisão de 2026-12: o reenvio existia só no servidor, chamado à mão.
// Agora sai pelo botão em Notas emitidas e sozinho, a cada 10 minutos, no
// computador de quem pode emitir nota.

// Mesma lista do servidor (PAPEIS_FISCAL_EMISSAO em _shared/guardaEntrada.ts).
const PAPEIS_REENVIO = ["admin", "gerente", "caixa"];

export const INTERVALO_REENVIO_AUTOMATICO_MS = 10 * 60_000;

export function podeReenviarNfce(papel) {
  return PAPEIS_REENVIO.includes(papel);
}

function plural(n, um, varios) {
  return `${n} ${n === 1 ? um : varios}`;
}

/**
 * Texto do resultado para a tela, a partir do que a função reenviar-nfce
 * devolveu. `tom` escolhe a cor: ok, aviso ou erro.
 */
export function mensagemDoReenvio(resultado) {
  if (!resultado?.ok) {
    return { tom: "erro", texto: "Não foi possível reenviar agora. Tente de novo em alguns minutos." };
  }
  const r = resultado.resumo ?? {};
  if (!r.total) return { tom: "ok", texto: "Não há notas pendentes para reenviar." };
  if (r.segredosProntos === false) {
    return {
      tom: "aviso",
      texto: "As notas continuam pendentes porque o certificado digital não está configurado.",
    };
  }
  const autorizadas = Number(r.autorizadas) || 0;
  const pendentes = (Number(r.aindaPendentes) || 0) + (Number(r.travadas) || 0) + (Number(r.falhas) || 0);
  const recusadas = Number(r.rejeitadas) || 0;
  const partes = [];
  if (autorizadas) partes.push(plural(autorizadas, "nota autorizada", "notas autorizadas"));
  if (pendentes) partes.push(plural(pendentes, "nota ainda pendente", "notas ainda pendentes"));
  if (recusadas) partes.push(plural(recusadas, "nota recusada pela SEFAZ", "notas recusadas pela SEFAZ"));
  const tom = pendentes || recusadas ? "aviso" : "ok";
  return { tom, texto: `${partes.join(", ")}.` };
}
