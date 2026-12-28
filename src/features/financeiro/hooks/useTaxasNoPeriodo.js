import { useMemo } from "react";
import { useCaixa, useConfig, useOffline, useSessao } from "@/context/AppContext";
import { ehGerencia } from "@/constants/roles";
import { calcularQuantoVaiCair, calcularTaxas, formasParaTaxa, vendasEntre } from "@/features/financeiro/regras/taxas";
import { DIAS_HISTORICO_LOCAL } from "@/features/relatorios/regras/relatorio";
import { diaLocalDaqui, hojeLocalISO } from "@/utils/datas";
import { useTaxasPagamento } from "./useTaxasPagamento";

/** Por que o lucro não pode ser mostrado agora, como o cartão diz; vazio quando pode. */
function porQueSemLucro({ faltamVendas, abrindo, estado }) {
  if (faltamVendas) return abrindo ? "carregando as vendas" : "faltam as vendas nesta tela";
  return { carregando: "carregando as taxas das maquininhas", erro: "as taxas das maquininhas não carregaram" }[estado] ?? "";
}

/**
 * O que as maquininhas descontam das vendas de um período e o que ainda vai cair,
 * para o Financeiro do computador e do celular (rodada 250). Só lê: não cria
 * lançamento nem entra no fluxo de caixa.
 *
 * @param {{ de: string, ate: string }} periodo
 */
export function useTaxasNoPeriodo({ de, ate }) {
  const { currentUser, loading } = useSessao();
  const { redeOnline } = useOffline();
  const { meiosPagamento, metodosCustom } = useConfig();
  const { sales, faltamVendas } = useCaixa();
  const { estado, linhas, semEstabelecimento, tentarDeNovo } = useTaxasPagamento();
  const hoje = hojeLocalISO();

  // As mesmas vendas para a receita, o custo e as taxas: o dia é o do estabelecimento.
  const vendas = useMemo(() => vendasEntre(sales, de, ate), [sales, de, ate]);
  const taxas = useMemo(() => calcularTaxas(vendas, linhas), [vendas, linhas]);
  const vaiCair = useMemo(() => calcularQuantoVaiCair(sales, linhas, hoje), [sales, linhas, hoje]);

  return {
    vendas, taxas, vaiCair, estado, semEstabelecimento, tentarDeNovo, faltamVendas,
    abrindo: Boolean(loading),
    online: redeOnline !== false,
    semLucro: porQueSemLucro({ faltamVendas, abrindo: loading, estado }),
    temCadastro: linhas.length > 0,
    formasAtivas: formasParaTaxa({ meiosPagamento, metodosCustom }).map((f) => f.id),
    rotulos: Object.fromEntries((metodosCustom ?? []).map((m) => [m.id, m.label])),
    podeCadastrar: ehGerencia(currentUser) && Boolean(currentUser?.permissions?.configuracoes),
    // O app carrega só as vendas dos últimos 90 dias; o primeiro deles vem pela metade.
    antesDasVendas: de < diaLocalDaqui(1 - DIAS_HISTORICO_LOCAL),
  };
}
