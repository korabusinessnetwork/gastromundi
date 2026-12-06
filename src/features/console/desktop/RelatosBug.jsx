import { useCallback, useEffect, useState } from "react";
import { LuMessageSquare, LuLoaderCircle, LuTriangleAlert, LuCircleCheck, LuMonitor, LuUser, LuStore } from "react-icons/lu";
import { listarRelatosBug, decidirPlanoRelato, pedirAjustePlano } from "@/features/console/dados/relatosBug";
import {
  situacaoDoRelato, ordenarRelatos, contarEsperandoDono, podeDecidir, FILTROS_RELATO, filtrarRelatos, contarPorFiltro,
} from "@/features/console/regras/relatosBug";
import DecisaoFeedbackModal from "./DecisaoFeedbackModal";
import "./RelatosBug.css";

function quando(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/**
 * Aba Feedbacks do Console: o que a equipe dos estabelecimentos mandou pelo
 * "Reportar algo" (defeito ou pedido de melhoria) e o plano que o Claude
 * escreveu para cada um. Nada é feito sem o dono aprovar
 * (docs/05_FLUXOS/CORRECAO_DE_BUGS.md).
 *
 * Por que é intuitivo: o número do que espera o dono fica no topo; a lista
 * vem do mais recente para o mais antigo, e os botões Todos, Não aprovados,
 * Aprovados e Em produção, cada um com a contagem, trocam o que aparece com um
 * toque, sem sair da aba; cada feedback mostra o pedido nas palavras de quem mandou, o plano em
 * português do dia a dia, e três botões: Aprovar e fazer, Pedir ajuste (com o
 * que mudar escrito ali mesmo) e Recusar, que pede confirmação.
 */
export default function RelatosBug() {
  const [relatos, setRelatos] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(false);
  // Janela de decisão aberta: { modo: "aprovar" | "ajustar", feedback }.
  const [janela, setJanela] = useState(null);
  const [decidindo, setDecidindo] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [filtro, setFiltro] = useState("todos");

  const carregar = useCallback(async () => {
    setCarregando(true);
    const { data, error } = await listarRelatosBug();
    setErro(Boolean(error));
    setRelatos(ordenarRelatos(data));
    setCarregando(false);
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  async function recusar(relato) {
    if (!window.confirm("Recusar este plano? O feedback fica registrado e nada é mudado no sistema.")) return;
    setDecidindo(relato.id);
    setAviso(null);
    const { error } = await decidirPlanoRelato(relato.id, false, "");
    setDecidindo(null);
    if (error) {
      setAviso({ tipo: "erro", texto: error.message || "Não deu para gravar a decisão. Tente de novo." });
      return;
    }
    setAviso({ tipo: "ok", texto: "Plano recusado." });
    carregar();
  }

  // Confirmação da janela: aprovar (com o jeito que o dono quer) ou pedir ajuste.
  async function confirmarJanela(texto) {
    const { modo, feedback } = janela;
    setDecidindo(feedback.id);
    setAviso(null);
    const { error } = modo === "ajustar"
      ? await pedirAjustePlano(feedback.id, texto)
      : await decidirPlanoRelato(feedback.id, true, texto);
    setDecidindo(null);
    if (error) {
      setAviso({ tipo: "erro", texto: error.message || "Não deu para gravar a decisão. Tente de novo." });
      setJanela(null);
      return;
    }
    setJanela(null);
    setAviso({
      tipo: "ok",
      texto: modo === "ajustar"
        ? "Ajuste pedido. O Claude reescreve o plano na próxima rodada e ele volta para você aprovar."
        : "Aprovado. O Claude faz na próxima rodada, de madrugada, do jeito que você escreveu.",
    });
    carregar();
  }

  if (carregando && relatos.length === 0) {
    return (
      <div className="console__estado">
        <LuLoaderCircle size={26} className="console__spin" aria-hidden />
        <p>Carregando os relatos…</p>
      </div>
    );
  }

  if (erro) {
    return (
      <div className="console__estado console__estado--erro">
        <LuTriangleAlert size={26} aria-hidden />
        <p>Não foi possível carregar os feedbacks.</p>
        <button type="button" className="console__novo" onClick={carregar}>Tentar de novo</button>
      </div>
    );
  }

  const esperando = contarEsperandoDono(relatos);
  const contagem = contarPorFiltro(relatos);
  const visiveis = filtrarRelatos(relatos, filtro);

  return (
    <section className="rbug" aria-label="Feedbacks da equipe">
      <header className="rbug__topo">
        <LuMessageSquare size={20} aria-hidden />
        <div>
          <h2 className="rbug__titulo">
            {esperando === 0 ? "Nada esperando você" : esperando === 1 ? "1 feedback esperando você" : `${esperando} feedbacks esperando você`}
          </h2>
          <p className="rbug__sub">
            O que a equipe manda pelo Reportar algo, defeito ou pedido de melhoria. Toda madrugada o Claude escreve um plano para cada um, e só faz o que você aprovar aqui.
          </p>
        </div>
      </header>

      {aviso && <p className={`rbug__aviso rbug__aviso--${aviso.tipo}`} role="status">{aviso.texto}</p>}

      {relatos.length > 0 && (
        <div className="rbug__filtros" role="group" aria-label="Mostrar feedbacks">
          {FILTROS_RELATO.map((f) => (
            <button key={f.chave} type="button"
                    className={`rbug__filtro${f.chave === filtro ? " rbug__filtro--ativo" : ""}`}
                    aria-pressed={f.chave === filtro} onClick={() => setFiltro(f.chave)}>
              {f.rotulo} <span className="rbug__filtro-num">{contagem[f.chave]}</span>
            </button>
          ))}
        </div>
      )}

      {relatos.length === 0 ? (
        <div className="console__estado">
          <LuCircleCheck size={26} aria-hidden />
          <p>Nenhum feedback da equipe até agora.</p>
        </div>
      ) : visiveis.length === 0 ? (
        <div className="console__estado">
          <LuCircleCheck size={26} aria-hidden />
          <p>Nenhum feedback neste filtro.</p>
          <button type="button" className="console__novo" onClick={() => setFiltro("todos")}>Ver todos</button>
        </div>
      ) : (
        <ul className="rbug__lista">
          {visiveis.map((r) => {
            const s = situacaoDoRelato(r);
            return (
              <li key={r.id} className={`rbug__item rbug__item--${s.tom}`}>
                <div className="rbug__cab">
                  <span className={`rbug__selo rbug__selo--${s.tom}`}>{s.texto}</span>
                  <span className="rbug__quando">{quando(r.created_at)}</span>
                </div>
                <div className="rbug__meta">
                  <span><LuStore size={12} aria-hidden /> {r.estabelecimento}</span>
                  {r.tela && <span><LuMonitor size={12} aria-hidden /> {r.tela}</span>}
                  {r.autor && <span><LuUser size={12} aria-hidden /> {r.autor}</span>}
                </div>
                <p className="rbug__texto">{r.texto}</p>

                {r.plano && (
                  <div className="rbug__bloco">
                    <span className="rbug__rotulo">Plano do Claude</span>
                    <p className="rbug__plano">{r.plano}</p>
                  </div>
                )}
                {r.triagem_nota && (
                  <div className="rbug__bloco">
                    <span className="rbug__rotulo">{s.chave === "corrigido" ? "O que mudou" : "Observação do Claude"}</span>
                    <p className="rbug__plano">{r.triagem_nota}</p>
                  </div>
                )}
                {r.decisao_obs && (
                  <div className="rbug__bloco">
                    <span className="rbug__rotulo">O que você escreveu</span>
                    <p className="rbug__plano">{r.decisao_obs}</p>
                  </div>
                )}

                {podeDecidir(r) && (
                  <div className="rbug__botoes">
                    <button type="button" className="rbug__btn" disabled={decidindo === r.id} onClick={() => recusar(r)}>
                      Recusar
                    </button>
                    <button type="button" className="rbug__btn" disabled={decidindo === r.id} onClick={() => setJanela({ modo: "ajustar", feedback: r })}>
                      Pedir ajuste
                    </button>
                    <button type="button" className="rbug__btn rbug__btn--pri" disabled={decidindo === r.id} onClick={() => setJanela({ modo: "aprovar", feedback: r })}>
                      Aprovar e fazer
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {janela && (
        <DecisaoFeedbackModal
          modo={janela.modo}
          feedback={janela.feedback}
          enviando={decidindo === janela.feedback.id}
          onConfirmar={confirmarJanela}
          onFechar={() => setJanela(null)}
        />
      )}
    </section>
  );
}
