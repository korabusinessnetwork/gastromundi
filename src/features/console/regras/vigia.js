// Regras do bloco "Vigia do banco" do Dashboard do Console (X-16). Funções
// puras: recebem o que a RPC devolveu e dizem o que a tela mostra.

/** Sem conferência há mais que isso, o agendamento parou de rodar. */
export const HORAS_PARA_PARADA = 36;

const SITUACAO = { mudou: "Mudou", novo: "Apareceu", sumiu: "Sumiu" };

// A RPC não existe enquanto a migration 20270121 não for aplicada: o
// PostgREST responde PGRST202 e o Postgres, 42883.
const VIGIA_NAO_INSTALADO = new Set(["PGRST202", "42883"]);

const FORMATO = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo",
});

/** "16/12 às 06:17", no horário de Brasília. */
export function formatarMomento(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const partes = Object.fromEntries(FORMATO.formatToParts(d).map((p) => [p.type, p.value]));
  return `${partes.day}/${partes.month} às ${partes.hour}:${partes.minute}`;
}

/**
 * @param {{dados: object|null, erro: object|null}} leitura
 * @param {Date} [agora]
 * @returns {{situacao: "ok"|"divergencia"|"parada"|"nunca"|"erro", titulo: string, detalhe: string, itens: Array<object>, alem: number, aviso: string|null}}
 */
export function resumirVigia({ dados, erro } = {}, agora = new Date()) {
  const base = { itens: [], alem: 0, aviso: null };

  if (erro) {
    if (VIGIA_NAO_INSTALADO.has(erro.code)) {
      return {
        ...base,
        situacao: "nunca",
        titulo: "A conferência do banco ainda não foi instalada",
        detalhe: "Aplique no Supabase a atualização do banco 20270121_vigia_do_banco.",
      };
    }
    return { ...base, situacao: "erro", titulo: "Não deu para ler a conferência do banco", detalhe: "Tente de novo em instantes." };
  }

  const ultima = dados?.ultima_conferencia ?? null;
  const total = Number(dados?.total_abertas) || 0;
  const horasDesde = ultima ? (agora.getTime() - new Date(ultima).getTime()) / 36e5 : null;
  const parada = horasDesde != null && horasDesde > HORAS_PARA_PARADA;
  const avisoParada = ultima
    ? `A última conferência foi em ${formatarMomento(ultima)}. No Supabase, em Integrations, Cron, confira se o agendamento vigia-do-banco está ativo.`
    : null;

  if (total > 0) {
    const itens = (dados.divergencias ?? []).map((d) => ({
      chave: d.objeto,
      objeto: d.objeto,
      situacao: SITUACAO[d.situacao] ?? d.situacao,
      quando: formatarMomento(d.achada_em),
    }));
    return {
      situacao: "divergencia",
      titulo: total === 1
        ? "1 mudança no banco fora das atualizações registradas"
        : `${total} mudanças no banco fora das atualizações registradas`,
      detalhe: "Alguém mudou o banco direto, sem passar pelo repositório. Se foi de propósito, registre a mudança numa atualização do banco; se não foi, desfaça. O aviso some sozinho quando o banco volta a bater com o registrado.",
      itens,
      alem: Math.max(0, total - itens.length),
      aviso: parada ? avisoParada : null,
    };
  }

  if (!ultima) {
    return {
      ...base,
      situacao: "nunca",
      titulo: "A conferência do banco ainda não rodou",
      detalhe: "No Supabase, ligue o pg_cron em Database, Extensions, e aplique de novo a atualização do banco 20270121_vigia_do_banco.",
    };
  }

  if (parada) {
    return { ...base, situacao: "parada", titulo: "A conferência do banco parou", detalhe: avisoParada };
  }

  const migration = dados?.referencia?.migration;
  return {
    ...base,
    situacao: "ok",
    titulo: "O banco bate com as atualizações registradas",
    detalhe: `Última conferência em ${formatarMomento(ultima)}.${migration ? ` Última atualização registrada: ${migration}.` : ""}`,
  };
}
