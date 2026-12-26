import { useEffect, useMemo, useState } from "react";
import { intervaloPeriodo } from "@/utils/datas";
import { formatarReais } from "@/lib/dinheiro";
import { listarPedidosDelivery, listarVendasCanceladasDoDelivery, formatarFormaPagamento } from "@/features/delivery/dados/deliveryPedidos";
import { compararOrigens, operacaoDoDelivery } from "@/features/relatorios/regras/relatorioDelivery";
import {
  LuStore, LuBike, LuBanknote, LuReceipt, LuChartBar,
  LuMapPin, LuClock, LuTruck, LuCircleX, LuCircleAlert,
} from "react-icons/lu";
import "./DeliveryReport.css";

/**
 * Relatório de Delivery (F011 + DELIVERY.md).
 *
 * Responde a pergunta que a tela de Vendas não respondia: quanto do
 * movimento é entrega e quanto é balcão. A comparação vem primeiro,
 * porque é para isso que se abre esta aba; o detalhe do delivery
 * (bairro, taxa, forma de pagamento, tempo) vem depois.
 *
 * O faturamento de cada lado sai de `vendas.origem` (marcado na origem
 * desde a migração 20261210 — sem contagem dupla e sem adivinhação); a
 * operação da entrega sai de `delivery_pedidos`, o histórico próprio do
 * delivery. As duas listas são recortadas pelo MESMO período escolhido
 * no topo da tela.
 *
 * O pedido entregue cuja venda foi cancelada no caixa sai da operação do
 * delivery, dos bairros e das formas de pagamento, como sai do cartão de
 * comparação e do Fechamento do delivery (rodada 298). As vendas canceladas
 * são lidas como no Fechamento: só as dos pedidos entregues lidos.
 */
export default function DeliveryReport({ vendas, periodo, customInicio, customFim, onExportar }) {
  const [pedidos, setPedidos] = useState([]);
  const [vendasCanceladas, setVendasCanceladas] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(null);
  // "Tentar de novo" soma uma tentativa, e a leitura roda outra vez.
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    setErro(null);
    (async () => {
      const lidos = await listarPedidosDelivery();
      if (!vivo) return;
      if (lidos.error) {
        setCarregando(false);
        setErro("Não foi possível carregar os pedidos de delivery agora.");
        return;
      }
      const lista = lidos.data ?? [];
      // Todos os entregues lidos, e não só os do período: trocar o período no
      // topo não relê nada, e a venda cancelada tem de continuar fora.
      const entregues = lista.filter((p) => p?.status === "entregue").map((p) => p.id);
      const canceladas = await listarVendasCanceladasDoDelivery(entregues);
      if (!vivo) return;
      setCarregando(false);
      if (canceladas.error) {
        // Sem saber o que foi desfeito no caixa, a operação não é mostrada:
        // somar a venda cancelada como faturamento é o defeito que esta
        // leitura existe para evitar.
        setErro("Não foi possível conferir as vendas canceladas no caixa agora. Os números do delivery ficam de fora até carregar.");
        return;
      }
      setPedidos(lista);
      setVendasCanceladas(canceladas.data ?? []);
    })();
    return () => { vivo = false; };
  }, [tentativa]);

  const { ini, fim } = useMemo(
    () => intervaloPeriodo(periodo, customInicio, customFim),
    [periodo, customInicio, customFim],
  );

  const dentroDoPeriodo = useMemo(() => (campo) => (registro) => {
    if (ini == null && fim == null) return true;
    const t = registro?.[campo] ? new Date(registro[campo]).getTime() : 0;
    return (ini == null || t >= ini) && (fim == null || t <= fim);
  }, [ini, fim]);

  const vendasPeriodo = useMemo(
    () => (vendas ?? []).filter(dentroDoPeriodo("at")),
    [vendas, dentroDoPeriodo],
  );
  const pedidosPeriodo = useMemo(
    () => pedidos.filter(dentroDoPeriodo("created_at")),
    [pedidos, dentroDoPeriodo],
  );

  const comparacao = useMemo(() => compararOrigens(vendasPeriodo), [vendasPeriodo]);
  const operacao = useMemo(
    () => operacaoDoDelivery(pedidosPeriodo, vendasCanceladas),
    [pedidosPeriodo, vendasCanceladas],
  );
  const { resumo, bairros, pagamentos, tempoMedio } = operacao;
  const foraPorVendaCancelada = operacao.vendasCanceladas.length;

  // Quem chama monta o PDF/planilha: aqui só entregamos as linhas prontas.
  // Lendo, ou com a leitura falhando, não há número certo do delivery: null faz
  // a exportação não montar arquivo, em vez de sair com o resumo zerado
  // (ajuste 1 da revisão da rodada 298). `falhou` diz a quem chama qual dos dois
  // é, para a barra desligada dizer por quê (ajuste da integração).
  useEffect(() => {
    if (carregando || erro) {
      onExportar?.(null, { falhou: Boolean(erro) });
      return;
    }
    onExportar?.({ comparacao, resumo, bairros, pagamentos, tempoMedio });
  }, [onExportar, carregando, erro, comparacao, resumo, bairros, pagamentos, tempoMedio]);

  if (carregando) {
    return <div className="delivery-report__estado">Carregando o movimento do delivery...</div>;
  }

  // Com a leitura falhando, os números do delivery não são mostrados, nem
  // zerados: zero ali seria um número falso. A comparação, que vem das vendas,
  // continua (rodada 298). O pedido que ficou de fora pela venda cancelada
  // também é movimento: sem ele na conta, o período cujo único pedido é esse
  // dizia "Nenhum movimento" e escondia a linha "Fora destas contas" (ajuste da
  // integração da rodada 298, segurança A-1).
  const semMovimento = !erro && comparacao.vendas === 0 && resumo.pedidos === 0 && foraPorVendaCancelada === 0;

  return (
    <div className="delivery-report">
      {erro && (
        <div className="delivery-report__erro" role="alert">
          <LuCircleAlert size={16} />
          <span className="delivery-report__erro-texto">{erro}</span>
          <button type="button" className="delivery-report__tentar" onClick={() => setTentativa((t) => t + 1)}>
            Tentar de novo
          </button>
        </div>
      )}

      {semMovimento ? (
        <div className="delivery-report__estado">
          <LuBike size={44} className="delivery-report__estado-icone" />
          <div className="delivery-report__estado-titulo">Nenhum movimento no período selecionado</div>
          <div className="delivery-report__estado-msg">Troque o período no topo da tela para ver outro intervalo.</div>
        </div>
      ) : (
        <>
          {/* ── A comparação: os dois lados, lado a lado ── */}
          <section>
            <h3 className="delivery-report__secao">Delivery x Frente de caixa</h3>
            <div className="delivery-report__comparacao">
              <LadoCard
                titulo="Frente de caixa"
                Icon={LuStore}
                cor="var(--gm-blue)"
                dados={comparacao.pdv}
              />
              <LadoCard
                titulo="Delivery"
                Icon={LuBike}
                cor="var(--gm-accent)"
                dados={comparacao.delivery}
              />
            </div>

            {/* Uma barra só, com os dois pedaços: a leitura de "quanto é
                delivery" não exige comparar dois números de cabeça. */}
            <div className="delivery-report__barra" role="img"
              aria-label={`Frente de caixa ${comparacao.pdv.participacao.toFixed(0)}%, delivery ${comparacao.delivery.participacao.toFixed(0)}% do faturamento`}
            >
              <div
                className="delivery-report__barra-pdv"
                style={{ "--fatia": `${comparacao.pdv.participacao}%` }}
              />
              <div
                className="delivery-report__barra-delivery"
                style={{ "--fatia": `${comparacao.delivery.participacao}%` }}
              />
            </div>
            <div className="delivery-report__barra-legenda">
              <span><i className="delivery-report__marca delivery-report__marca--pdv" /> Frente de caixa {comparacao.pdv.participacao.toFixed(0)}%</span>
              <span><i className="delivery-report__marca delivery-report__marca--delivery" /> Delivery {comparacao.delivery.participacao.toFixed(0)}%</span>
              <strong>{formatarReais(comparacao.total)} no total</strong>
            </div>
          </section>

          {/* ── O delivery por dentro, que só aparece com a leitura certa ── */}
          {!erro && (
            <>
              <section>
                <h3 className="delivery-report__secao">Operação do delivery</h3>
                <div className="delivery-report__kpis">
                  <Kpi label="Pedidos"            valor={resumo.pedidos}                       Icon={LuReceipt}  cor="var(--gm-blue)" />
                  <Kpi label="Entregues"          valor={resumo.entregues}                     Icon={LuTruck}    cor="var(--gm-green)" />
                  <Kpi label="Em andamento"       valor={resumo.emAndamento}                   Icon={LuClock}    cor="var(--gm-warn)" />
                  <Kpi label="Cancelados"         valor={resumo.cancelados}                    Icon={LuCircleX}  cor="var(--gm-red)" />
                  <Kpi label="Faturamento"        valor={formatarReais(resumo.faturamento)}    Icon={LuBanknote} cor="var(--gm-green)" />
                  <Kpi label="Taxas de entrega"   valor={formatarReais(resumo.taxaEntrega)}    Icon={LuBike}     cor="var(--gm-accent)" />
                  <Kpi label="Ticket médio"       valor={formatarReais(resumo.ticket)}         Icon={LuChartBar} cor="var(--gm-accent)" />
                  <Kpi
                    label="Tempo até entregar"
                    valor={tempoMedio == null ? "—" : `${Math.round(tempoMedio)} min`}
                    Icon={LuClock}
                    cor="var(--gm-muted)"
                  />
                </div>
                {foraPorVendaCancelada > 0 && (
                  <p className="delivery-report__nota" role="note">
                    Fora destas contas: {foraPorVendaCancelada}{" "}
                    {foraPorVendaCancelada === 1 ? "pedido entregue" : "pedidos entregues"} com a venda cancelada no caixa
                    ({formatarReais(operacao.valorVendasCanceladas)}).
                  </p>
                )}
              </section>

              {/* ── Onde vende e como paga ── */}
              <div className="delivery-report__colunas">
                <section>
                  <h3 className="delivery-report__secao"><LuMapPin size={14} /> Bairros que mais pedem</h3>
                  <Ranking linhas={bairros} vazio="Nenhum pedido de entrega no período." />
                </section>
                <section>
                  <h3 className="delivery-report__secao"><LuBanknote size={14} /> Como o delivery paga</h3>
                  {/* O delivery tem vocabulário próprio de pagamento
                      ("Cartão na entrega"); o rotuloMetodo do PDV não conhece
                      "cartao" e mostraria o código cru. */}
                  <Ranking
                    linhas={pagamentos.map((l) => ({ ...l, nome: formatarFormaPagamento(l.nome) }))}
                    vazio="Nenhum pagamento registrado no período."
                  />
                </section>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

/** Um lado do balcão: faturamento em destaque, o resto embaixo. */
function LadoCard({ titulo, Icon, cor, dados }) {
  return (
    <div className="delivery-report__lado" style={{ "--lado-cor": cor }}>
      <div className="delivery-report__lado-topo">
        <Icon size={16} color={cor} />
        <span className="delivery-report__lado-titulo">{titulo}</span>
        <span className="delivery-report__lado-fatia">{dados.participacao.toFixed(0)}%</span>
      </div>
      <div className="delivery-report__lado-valor">{formatarReais(dados.total)}</div>
      <div className="delivery-report__lado-linhas">
        <span>{dados.vendas} {dados.vendas === 1 ? "venda" : "vendas"}</span>
        <span>Ticket {formatarReais(dados.ticket)}</span>
      </div>
    </div>
  );
}

function Kpi({ label, valor, Icon, cor }) {
  return (
    <div className="delivery-report__kpi" style={{ "--kpi-cor": cor }}>
      <div className="delivery-report__kpi-topo">
        <Icon size={14} color={cor} />
        <span className="delivery-report__kpi-label">{label}</span>
      </div>
      <div className="delivery-report__kpi-valor">{valor}</div>
    </div>
  );
}

/** Lista com barra proporcional — dá para ver a diferença sem ler os números. */
function Ranking({ linhas, vazio }) {
  if (linhas.length === 0) {
    return <div className="delivery-report__vazio">{vazio}</div>;
  }
  const maior = Math.max(...linhas.map((l) => l.total), 1);
  return (
    <div className="delivery-report__ranking">
      {linhas.map((l) => (
        <div key={l.nome} className="delivery-report__ranking-linha">
          <div className="delivery-report__ranking-topo">
            <span className="delivery-report__ranking-nome">{l.nome}</span>
            <span className="delivery-report__ranking-valor">
              {formatarReais(l.total)} <em>· {l.pedidos} {l.pedidos === 1 ? "pedido" : "pedidos"}</em>
            </span>
          </div>
          <div className="delivery-report__ranking-trilho">
            <div
              className="delivery-report__ranking-barra"
              style={{ "--fatia": `${Math.max(2, (l.total / maior) * 100)}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
