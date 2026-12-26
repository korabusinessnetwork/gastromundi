import { useState } from "react";
import { useSessao, useConfig } from "@/context/AppContext";
import { METODOS_CATALOG } from "@/constants/metodosPagamento";
import { fraseDaRecusa, recusaDeAcesso } from "@/features/cardapio/regras/recusaDeAcesso";

export const LENDO_AS_FORMAS = "Lendo as formas de pagamento salvas…";
export const NAO_LEU_AS_FORMAS =
  "Não deu para ler as formas de pagamento salvas. Para não apagar nenhuma, a lista fica travada. Recarregue a página para tentar de novo.";

/**
 * As formas de pagamento ativas que a tela mostra, no computador e no celular
 * (rodada 300, item 4 do reteste; o celular entrou no ajuste da revisão).
 *
 * A lista segue a configuração do estabelecimento, e só o que a pessoa marcou e
 * ainda não salvou fica no rascunho. Antes cada tela copiava a lista uma vez, ao
 * abrir: aberta antes da carga, a cópia era a padrão, e o Salvar tirava a forma
 * personalizada ativa das formas aceitas no caixa.
 *
 * `configLida`: a lista veio do banco, e deste estabelecimento. Antes disso
 * nada se grava, porque qualquer gravação trocaria a lista salva pela padrão (ou
 * pela do estabelecimento da conta que estava antes na tela). `avisoDeLeitura`
 * diz à pessoa por que a lista está travada, ou é `null` quando não está.
 *
 * `fraseDaRecusaDaGravacao` (ajuste 2 da integração): a gravação recusada a quem
 * perdeu o cargo de administrador (rebaixado a caixa ou a garçom, ou desligado,
 * pelas regras config_*_so_gestao_ativa da 20270313) pede a releitura do próprio
 * cadastro, como o Cadastro de Produtos, e devolve a frase que resolve; a da
 * mensalidade devolve a frase dela, sem releitura. `null` no resto, para a tela
 * pôr a sua.
 */
export function useFormasDePagamentoAtivas() {
  const { loading, tenant, conferirMeuCadastro } = useSessao();
  const { meiosPagamento, configLidaDe } = useConfig();
  const [rascunho, setRascunho] = useState(null);

  const ativos = rascunho ?? (meiosPagamento?.length ? meiosPagamento : METODOS_CATALOG.map((m) => m.id));
  const configLida = Boolean(tenant?.id) && configLidaDe === tenant.id;
  const avisoDeLeitura = configLida ? null : loading ? LENDO_AS_FORMAS : NAO_LEU_AS_FORMAS;

  /** Liga ou desliga uma forma no rascunho, a partir do que a tela mostra. */
  const alternar = (id) => setRascunho(ativos.includes(id) ? ativos.filter((m) => m !== id) : [...ativos, id]);
  /** A lista gravada passa a ser a da configuração de novo. */
  const descartarRascunho = () => setRascunho(null);

  const fraseDaRecusaDaGravacao = (error, opcoes) => {
    if (recusaDeAcesso(error)) conferirMeuCadastro?.();
    return fraseDaRecusa(error, opcoes);
  };

  return { ativos, configLida, avisoDeLeitura, alternar, descartarRascunho, fraseDaRecusaDaGravacao };
}
