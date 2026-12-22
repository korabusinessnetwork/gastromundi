import { LuCheck, LuChevronDown, LuListChecks } from "react-icons/lu";
import PassoDaVez from "./PassoDaVez";
import "./PrimeirosPassos.css";

/**
 * Quadro "Primeiros passos" (rodada 234): leva quem acabou de contratar do
 * cardápio até a primeira venda, e depois some. Aparece no Dashboard, na
 * Frente de Caixa com o caixa fechado e, com o caixa aberto, dentro do painel
 * do cabeçalho (`noPainel`, que já abre e fecha sozinho).
 *
 * Por que é intuitivo: um passo por vez em destaque, com um botão só; o que já
 * foi feito se marca sozinho e encolhe; o progresso é dito em palavras; e o
 * que se resolve num toque se resolve ali, sem trocar de tela.
 *
 * @param {object} p
 * @param {object} p.guia - o que `usePrimeirosPassos` devolve
 * @param {Record<string, () => void>} [p.acoes] - o que a Frente de Caixa faz no lugar de trocar de tela
 * @param {string[]} [p.depois] - assuntos do Falta configurar que esperam a primeira venda
 */
export default function PrimeirosPassos({ guia, acoes, noPainel = false, aoEscolher, depois = [] }) {
  const { passos, feitos, total, proximo, recolhido, alternarRecolhido } = guia;
  const progresso = `${feitos} de ${total}`;

  if (recolhido && !noPainel) {
    return (
      <button type="button" className="primeiros-passos-linha" aria-expanded="false" onClick={alternarRecolhido}>
        <LuListChecks size={18} aria-hidden="true" className="primeiros-passos__icone" />
        <span className="primeiros-passos-linha__texto">
          <b>Primeiros passos, {progresso}</b>
          {proximo && <span>Próximo: {proximo.titulo}</span>}
        </span>
        <LuChevronDown size={18} aria-hidden="true" />
      </button>
    );
  }

  return (
    <section className={`primeiros-passos${noPainel ? " primeiros-passos--painel" : ""}`} aria-labelledby="primeiros-passos-titulo">
      <div className="primeiros-passos__topo">
        <LuListChecks size={20} aria-hidden="true" className="primeiros-passos__icone" />
        <h2 id="primeiros-passos-titulo" className="primeiros-passos__titulo">Primeiros passos</h2>
        <span role="status" className="primeiros-passos__progresso">{progresso}</span>
        {!noPainel && (
          <button type="button" className="primeiros-passos__recolher" aria-expanded="true" onClick={alternarRecolhido}>
            Recolher
          </button>
        )}
      </div>
      <p className="primeiros-passos__apoio">Do cardápio até a sua primeira venda.</p>

      <ol className="primeiros-passos__lista">
        {passos.map((passo, i) => {
          if (passo === proximo) return <PassoDaVez key={passo.chave} passo={passo} numero={i + 1} guia={guia} acoes={acoes} aoEscolher={aoEscolher} />;
          return (
            <li key={passo.chave} className={`primeiros-passos__passo${passo.feito ? " primeiros-passos__passo--feito" : ""}`}>
              <span className="primeiros-passos__marca" aria-hidden="true">{passo.feito ? <LuCheck size={14} /> : i + 1}</span>
              <span className="primeiros-passos__nome">{passo.titulo}</span>
              {passo.feito && <span className="primeiros-passos__resumo">{passo.resumo}</span>}
            </li>
          );
        })}
      </ol>

      {depois.length > 0 && (
        <p className="primeiros-passos__depois">
          {depois.join(" e ")} {depois.length === 1 ? "fica" : "ficam"} para depois da primeira venda, no quadro Falta configurar.
        </p>
      )}
    </section>
  );
}
