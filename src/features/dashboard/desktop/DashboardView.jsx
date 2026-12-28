import { useState } from "react";
import { LuLayoutDashboard, LuTriangleAlert } from "react-icons/lu";
import { formatarReais } from "@/lib/dinheiro";
import { useDashboard } from "@/features/dashboard/hooks/useDashboard";
import { PERIODOS, variacao, serieDeHoras, serieDoMes, resumoDoMes, diasAte } from "@/features/dashboard/regras/painel";
import { ticketMedio } from "@/features/caixa/regras/vendas";
import CartaoNumero from "./CartaoNumero";
import MetaDoMes from "./MetaDoMes";
import GraficoHoras from "./GraficoHoras";
import GraficoDiasDoMes from "./GraficoDiasDoMes";
import FormasPagamento from "./FormasPagamento";
import MaisVendidos from "./MaisVendidos";
import ComandasAntigas from "./ComandasAntigas";
import PrecisaAtencao from "./PrecisaAtencao";
import ResumoCaixa from "./ResumoCaixa";
import CmvAcimaModal from "./CmvAcimaModal";
import FaltaConfigurar from "@/features/configuracoes/desktop/FaltaConfigurar";
import { usePendenciasDeConfiguracao } from "@/features/configuracoes/hooks/usePendenciasDeConfiguracao";
import PrimeirosPassos from "@/features/configuracoes/desktop/PrimeirosPassos";
import ParabensPrimeiraVenda from "@/features/configuracoes/desktop/ParabensPrimeiraVenda";
import { usePrimeirosPassos } from "@/features/configuracoes/hooks/usePrimeirosPassos";
import "./DashboardView.css";

const DO_PERIODO = { hoje: "de hoje", ontem: "de ontem", semana: "desta semana", mes: "deste mês" };

// Dashboard do proprietário: tudo o que está acontecendo, numa tela só.
// Por que é intuitivo: o número mais importante (quanto vendeu) vem primeiro
// e grande, cada número diz contra o que está sendo comparado em palavras, o
// período se troca num toque no topo, e a coluna da direita mostra só o que
// pede ação agora.
export default function DashboardView() {
  const { periodo, setPeriodo, vendas, erro, atualizadoEm, meta, definirMeta, certificado, rotulosMetodo, aoVivo, podeDefinirMeta, veHistorico, cmv, definirCmvMaximo, custoNaoConferido, recarregarFichas } = useDashboard();
  const [verCmv, setVerCmv] = useState(false);
  const { pendencias } = usePendenciasDeConfiguracao();
  const guia = usePrimeirosPassos();
  const agora = new Date();
  const doPeriodo = DO_PERIODO[periodo];
  const atual = vendas?.tipo === periodo ? vendas.atual : null;
  const comp = vendas?.tipo === periodo ? vendas.comparacao : null;
  const fatAtual = Number(atual?.faturamento) || 0;
  const numAtual = Number(atual?.numero_vendas) || 0;
  const ticket = ticketMedio(fatAtual, numAtual);
  const ticketComp = ticketMedio(Number(comp?.faturamento) || 0, Number(comp?.numero_vendas) || 0);
  const origem = Object.fromEntries((atual?.por_origem ?? []).map((o) => [o.origem, Number(o.quantidade) || 0]));
  const serieMes = serieDoMes(vendas?.mes?.por_dia, agora);
  const resumoMes = resumoDoMes(serieMes, agora);
  const horas = serieDeHoras(atual?.por_hora);
  const carregando = !atual;
  const nomeMes = agora.toLocaleDateString("pt-BR", { month: "long" });

  return (
    <div className="dashboard">
      <header className="dashboard__topo">
        <h1 className="dashboard__titulo"><LuLayoutDashboard size={20} aria-hidden="true" /> Dashboard</h1>
        <span className="dashboard__vivo" role="status">
          <i aria-hidden="true" />
          {atualizadoEm ? `Ao vivo, atualizado às ${atualizadoEm.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : "Carregando os números..."}
        </span>
        <div className="dashboard__periodos" role="group" aria-label="Período">
          {PERIODOS.map((p) => (
            <button key={p.id} type="button" aria-pressed={periodo === p.id} onClick={() => setPeriodo(p.id)}
              className={`dashboard__periodo${periodo === p.id ? " dashboard__periodo--ativo" : ""}`}>{p.rotulo}</button>
          ))}
        </div>
      </header>

      {erro && <div className="dashboard__erro" role="alert"><LuTriangleAlert size={16} aria-hidden="true" /> {erro}</div>}

      {/* Estabelecimento novo: um caminho só, até a primeira venda (rodada 234).
          Enquanto ele está na tela, o Falta configurar espera a vez. */}
      {guia.mostra && <PrimeirosPassos guia={guia} depois={[...new Set(pendencias.map((p) => p.assunto))]} />}
      {guia.parabens && <ParabensPrimeiraVenda guia={guia} />}

      {/* O que falta configurar, para dono e gerente (pedido do dono, 2026-12-05). */}
      {!guia.mostra && !guia.verificando && <FaltaConfigurar pendencias={pendencias} />}

      <section className="dashboard__numeros" aria-label="Números principais">
        <CartaoNumero rotulo={`Faturamento ${doPeriodo}`} valor={carregando ? "..." : formatarReais(fatAtual)}
          variacao={carregando ? null : variacao(fatAtual, comp?.faturamento)} rotuloComparacao={vendas?.rotuloComparacao}
          apoio={carregando ? "" : "Sem período anterior para comparar"} />
        <CartaoNumero rotulo="Faturamento do mês" valor={vendas?.mes ? formatarReais(vendas.mes.faturamento) : "..."}>
          {vendas?.mes && <MetaDoMes faturamento={vendas.mes.faturamento} meta={meta} podeDefinir={podeDefinirMeta} onDefinir={definirMeta} />}
        </CartaoNumero>
        <CartaoNumero rotulo={`Ticket médio ${doPeriodo}`} valor={carregando ? "..." : formatarReais(ticket)}
          variacao={carregando ? null : variacao(ticket, ticketComp)} rotuloComparacao={vendas?.rotuloComparacao}
          apoio={carregando ? "" : "Sem período anterior para comparar"} />
        <CartaoNumero rotulo="Comandas abertas agora" valor={String(aoVivo.abertas.quantidade)}
          apoio={aoVivo.abertas.quantidade > 0 ? `${formatarReais(aoVivo.abertas.total)} ainda por receber` : "Nenhuma comanda aberta"} />
        <CartaoNumero rotulo={`Vendas ${doPeriodo}`} valor={carregando ? "..." : String(numAtual)}
          apoio={carregando ? "" : `${origem.pdv ?? 0} no salão, ${origem.delivery ?? 0} no delivery`} />
      </section>

      <section className="dashboard__grade">
        <div className="dashboard__coluna">
          <div className="dashboard__cartao">
            <h2 className="dashboard__subtitulo">Vendas por hora, {PERIODOS.find((p) => p.id === periodo).rotulo.toLowerCase()}</h2>
            {carregando ? <p className="dashboard__vazio">Carregando...</p>
              : fatAtual === 0 && !vendas?.mediaHoras ? <p className="dashboard__vazio">Nenhuma venda ainda {doPeriodo}.</p>
              : <GraficoHoras serie={horas} media={vendas?.mediaHoras} horaAtual={periodo === "hoje" ? agora.getHours() : null} />}
          </div>
          <div className="dashboard__cartao">
            <h2 className="dashboard__subtitulo">Faturamento de cada dia do mês <small>{nomeMes}</small></h2>
            {vendas?.mes ? (
              <>
                <GraficoDiasDoMes serie={serieMes} hoje={agora.getDate()} />
                <div className="dashboard__rodape-grafico">
                  {resumoMes.melhor
                    ? <><span>Melhor dia: {resumoMes.melhor.dia}, {formatarReais(resumoMes.melhor.total)}</span><span>Média: {formatarReais(resumoMes.media)} por dia com venda</span></>
                    : <span>Nenhuma venda ainda este mês.</span>}
                </div>
              </>
            ) : <p className="dashboard__vazio">Carregando...</p>}
          </div>
        </div>

        <div className="dashboard__coluna">
          <div className="dashboard__cartao">
            <h2 className="dashboard__subtitulo">Como os clientes pagaram <small>{doPeriodo}</small></h2>
            {carregando ? <p className="dashboard__vazio">Carregando...</p> : <FormasPagamento porMetodo={atual.por_metodo} rotulos={rotulosMetodo} />}
          </div>
          <div className="dashboard__cartao">
            <h2 className="dashboard__subtitulo">Mais vendidos <small>{doPeriodo}, em reais</small></h2>
            {carregando ? <p className="dashboard__vazio">Carregando...</p> : <MaisVendidos produtos={atual.top_produtos} />}
          </div>
        </div>

        <div className="dashboard__coluna">
          <div className="dashboard__cartao">
            <h2 className="dashboard__subtitulo">Comandas abertas há mais tempo <small>{aoVivo.abertas.quantidade} abertas</small></h2>
            <ComandasAntigas comandas={aoVivo.antigas} />
          </div>
          <div className="dashboard__cartao">
            <h2 className="dashboard__subtitulo">Precisa da sua atenção</h2>
            <PrecisaAtencao estoqueBaixo={aoVivo.estoqueBaixo} cancelamentos={aoVivo.cancelamentos} veHistorico={veHistorico}
              diasCertificado={certificado ? diasAte(certificado.valido_ate, agora) : null}
              cmv={cmv} onAbrirCmv={() => setVerCmv(true)}
              custoNaoConferido={custoNaoConferido} onConferirCusto={recarregarFichas} />
          </div>
          <div className="dashboard__cartao">
            <h2 className="dashboard__subtitulo">Caixa</h2>
            {/* O caixa que nunca foi aberto está fechado, como o guia diz ao lado. */}
            <ResumoCaixa caixa={guia.caixaPorAbrir ? { ...aoVivo.caixa, aberto: false } : aoVivo.caixa} />
          </div>
        </div>
      </section>

      {verCmv && cmv && (
        <CmvAcimaModal cmv={cmv} podeAjustar={podeDefinirMeta} onAjustarLimite={definirCmvMaximo} onFechar={() => setVerCmv(false)} />
      )}
    </div>
  );
}
