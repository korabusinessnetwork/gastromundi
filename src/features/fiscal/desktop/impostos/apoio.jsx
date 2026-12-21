import { CATEGORIAS_SEM_NOTA } from "@/features/fiscal/regras/preenchimentoFiscal";

// Produção e Insumo não são vendidos: a regra mora em preenchimentoFiscal.js,
// que o quadro da Configuração fiscal e as pendências também usam.
export const CATS_EXCLUIDAS = CATEGORIAS_SEM_NOTA;

export const EMPTY_FISCAL = {
  ncm: "", cest: "", cfop: "",
  origem_mercadoria: "0",
  csosn: "", cst_icms: "",
  aliquota_icms: "", reducao_base_icms: "",
  cst_ipi: "", aliquota_ipi: "",
  cst_pis: "", aliquota_pis: "",
  cst_cofins: "", aliquota_cofins: "",
  aliquota_ibs: "", aliquota_cbs: "", aliquota_is: "",
  observacao_fiscal: "",
};

// Formulário a partir do que o banco devolveu (TD027). O banco guarda `null` no
// campo sem valor, e espalhar `null` por cima dos vazios padrão quebrava o
// salvar (`.trim()` em `null`) e deixava campo controlado sem valor. Campo nulo
// ou ausente fica com o vazio padrão; campo que não é do formulário fica de fora.
export function formularioFiscal(dadosSalvos) {
  const form = { ...EMPTY_FISCAL };
  for (const campo of Object.keys(EMPTY_FISCAL)) {
    const valor = dadosSalvos?.[campo];
    if (valor != null) form[campo] = valor;
  }
  return form;
}

export const ORIGENS = [
  { v: "0", l: "0, Nacional" },
  { v: "1", l: "1, Estrangeira (importação direta)" },
  { v: "2", l: "2, Estrangeira (mercado interno)" },
  { v: "3", l: "3, Nacional c/ + de 40% de conteúdo estrangeiro" },
  { v: "4", l: "4, Nacional produção básica" },
  { v: "5", l: "5, Nacional c/ até 40% de conteúdo estrangeiro" },
];

export const CSOSN_OPTS = [
  { v: "101", l: "101, Tributada com permissão de crédito" },
  { v: "102", l: "102, Tributada sem permissão de crédito" },
  { v: "103", l: "103, Isenção para faixa de receita bruta" },
  { v: "300", l: "300, Imune" },
  { v: "400", l: "400, Não tributada" },
  { v: "500", l: "500, ICMS cobrado anteriormente por ST" },
  { v: "900", l: "900, Outros" },
];

export const CST_ICMS_OPTS = [
  { v: "00", l: "00, Tributada integralmente" },
  { v: "20", l: "20, Com redução de base de cálculo" },
  { v: "40", l: "40, Isenta" },
  { v: "41", l: "41, Não tributada" },
  { v: "50", l: "50, Suspensão" },
  { v: "60", l: "60, ICMS cobrado anteriormente por ST" },
  { v: "90", l: "90, Outros" },
];

export const CST_PIS_COFINS = [
  { v: "01", l: "01, Operação tributável (alíquota normal)" },
  { v: "02", l: "02, Operação tributável (alíquota diferenciada)" },
  { v: "03", l: "03, Operação tributável (alíquota por unidade)" },
  { v: "04", l: "04, Operação tributável (monofásica, revenda a alíquota zero)" },
  { v: "05", l: "05, Operação tributável (substituição tributária)" },
  { v: "06", l: "06, Operação tributável (alíquota zero)" },
  { v: "07", l: "07, Operação isenta" },
  { v: "08", l: "08, Operação sem incidência" },
  { v: "09", l: "09, Operação com suspensão" },
  { v: "49", l: "49, Outras saídas" },
  { v: "99", l: "99, Outras operações" },
];

// ── helpers UI ───────────────────────────────────────────────────────

// Abas de "Mais opções" (T-12): o essencial para a nota sair (NCM, CFOP e a
// situação do ICMS) fica sempre à vista; o resto só abre quando o contador pedir.
export const ABAS_MODAL = [
  { id: "icms",       label: "ICMS" },
  { id: "pis_cofins", label: "PIS e COFINS" },
  { id: "ipi",        label: "IPI" },
  { id: "reforma",    label: "Reforma tributária" },
  { id: "observacao", label: "Observação" },
];
