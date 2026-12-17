/**
 * Banco de mentira para `config_delivery`, pendurado no mock do Supabase
 * (`createMockSupabase`). Serve aos testes do achado C11 (Rodada 197).
 *
 * A tabela tem uma linha por estabelecimento (`tenant_id` é a chave). O
 * upsert aqui faz o que o PostgREST faz com um objeto só: `INSERT ... ON
 * CONFLICT (tenant_id) DO UPDATE SET` apenas nas colunas que vieram no
 * corpo; as outras ficam como estavam. Por isso o teste mede o efeito no
 * BANCO, e não qual função a tela chamou: gravar a linha inteira a partir de
 * uma cópia velha desfaz o que outra tela salvou, e gravar só o campo que
 * mudou não desfaz.
 *
 * `banco.antesDaProximaEscrita(fn)` roda `fn(linha)` logo antes da próxima
 * escrita, para simular outra tela ou outro aparelho gravando entre a leitura
 * desta tela e a escrita dela. Não depende da ordem das leituras (a aba
 * Pedidos também lê a configuração ao montar).
 *
 * `banco.erroDeLeitura` (TD032, Rodada 202): enquanto tiver um erro, toda
 * leitura devolve esse erro, para o teste provar que leitura que falha não
 * grava.
 */
const PADRAO = {
  aberto: false,
  pedido_minimo: 0,
  tempo_preparo_min: 30,
  horario: {},
  faixas_taxa: [],
  origem_lat: null,
  origem_lng: null,
  endereco_origem: null,
  endereco_origem_bloqueado: false,
  permite_retirada: false,
  whatsapp_no_aceite: false,
  aceite_automatico: false,
  espelhar_desabilitado: false,
  sincronizar_automatico: false,
};

const copiar = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));

export function instalarConfigDeliveryFalsa(supabase, linhaInicial) {
  let antesDaEscrita = null;
  const banco = {
    linha: linhaInicial ? copiar({ ...PADRAO, ...linhaInicial }) : null,
    erroDeLeitura: null,
    /** Corpo de cada escrita, na ordem. */
    escritas: [],
    antesDaProximaEscrita(fn) {
      antesDaEscrita = fn;
    },
  };

  supabase.setTableHandler("config_delivery", ({ method, args }) => {
    if (method === "select") {
      if (banco.erroDeLeitura) return { data: null, error: banco.erroDeLeitura };
      return { data: copiar(banco.linha), error: null };
    }
    if (method === "upsert" || method === "update") {
      if (antesDaEscrita) {
        const fn = antesDaEscrita;
        antesDaEscrita = null;
        fn(banco.linha);
      }
      const corpo = copiar(args[0]);
      banco.escritas.push(corpo);
      banco.linha = { ...(banco.linha ?? PADRAO), ...corpo };
      return { data: copiar(banco.linha), error: null };
    }
    return undefined;
  });

  return banco;
}
