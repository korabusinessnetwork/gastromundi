import { LuServer, LuGauge, LuClock, LuExternalLink, LuTriangleAlert } from "react-icons/lu";
import {
  contarPagantes, faseDaPlataforma, sinaisDeInfraestrutura,
} from "@/features/console/regras/infraestrutura";
import "./InfraestruturaConsole.css";

const ORDEM = { agora: 0, painel: 1, depois: 2 };

/**
 * Bloco Infraestrutura do Dashboard do Console (pedido do dono, 2026-12-05):
 * em que fase do plano de capacidade a Kora está, o que assinar nela e os
 * sinais que dizem a hora de cada assinatura.
 *
 * Por que é intuitivo (Princípio nº 1): a primeira linha responde "em que
 * fase estou e quanto falta para a próxima"; logo abaixo vem o que assinar
 * agora. Na lista de sinais, o que já chegou a hora aparece primeiro, o que
 * o Console não consegue medir diz onde olhar com um botão que abre o painel
 * certo, e o que ainda não chegou fica por último, dizendo quando chega.
 */
export default function InfraestruturaConsole({ kpis, urlSupabase }) {
  const pagantes = contarPagantes(kpis);
  const { fase, proxima, faltam, alemDoPlano } = faseDaPlataforma(pagantes);
  const sinais = [...sinaisDeInfraestrutura(pagantes, urlSupabase)]
    .sort((a, b) => ORDEM[a.situacao] - ORDEM[b.situacao]);

  return (
    <section className="cinfra" aria-labelledby="cinfra-titulo">
      <h2 id="cinfra-titulo" className="cinfra__titulo">Infraestrutura</h2>

      <div className="cinfra__fase">
        <span className="cinfra__fase-icone" aria-hidden><LuServer size={20} /></span>
        <div className="cinfra__fase-texto">
          <strong className="cinfra__fase-nome">Fase {fase.numero}: {fase.nome}</strong>
          <span className="cinfra__fase-detalhe">
            {pagantes === 1 ? "1 cliente pagante" : `${pagantes} clientes pagantes`}, custo previsto {fase.custo}.
          </span>
          <span className="cinfra__fase-detalhe">
            {alemDoPlano
              ? "Passou de 500 clientes, o plano de capacidade precisa ser refeito."
              : proxima
                ? `Próxima fase, ${proxima.nome}, ${faltam === 1 ? "com mais 1 cliente" : `com mais ${faltam} clientes`}.`
                : "Última fase do plano."}
          </span>
        </div>
      </div>

      <div className="cinfra__assinar">
        <p className="cinfra__subtitulo">O que assinar nesta fase</p>
        <ul className="cinfra__lista">
          {fase.assinar.map((item) => <li key={item}>{item}</li>)}
        </ul>
      </div>

      <p className="cinfra__subtitulo">Sinais para acompanhar</p>
      <ul className="cinfra__sinais">
        {sinais.map((s) => (
          <li key={s.chave} className={`cinfra__sinal cinfra__sinal--${s.situacao}`}>
            <Selo sinal={s} />
            <div className="cinfra__sinal-texto">
              <strong>{s.sinal}</strong>
              <span>{s.acao}</span>
              {s.situacao === "painel" && <span className="cinfra__onde">Onde olhar: {s.onde}</span>}
            </div>
            {s.link && (
              <a className="cinfra__link" href={s.link.href} target="_blank" rel="noopener noreferrer">
                {s.link.rotulo} <LuExternalLink size={14} aria-hidden />
              </a>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Selo({ sinal }) {
  if (sinal.situacao === "agora") {
    return <span className="cinfra__selo cinfra__selo--agora"><LuTriangleAlert size={14} aria-hidden /> Hora de assinar</span>;
  }
  if (sinal.situacao === "depois") {
    return <span className="cinfra__selo cinfra__selo--depois"><LuClock size={14} aria-hidden /> {sinal.quando}</span>;
  }
  return <span className="cinfra__selo cinfra__selo--painel"><LuGauge size={14} aria-hidden /> Conferir no painel</span>;
}
