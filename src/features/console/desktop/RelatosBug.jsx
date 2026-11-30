import { useCallback, useEffect, useState } from "react";
import { LuBug, LuLoaderCircle, LuTriangleAlert, LuCircleCheck, LuMonitor, LuUser, LuStore } from "react-icons/lu";
import { listarRelatosBug, decidirPlanoRelato } from "@/features/console/dados/relatosBug";
import { situacaoDoRelato, ordenarRelatos, contarEsperandoDono, podeDecidir } from "@/features/console/regras/relatosBug";
import "./RelatosBug.css";

function quando(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/**
 * Aba Bugs do Console: o que a equipe dos estabelecimentos relatou de defeito
 * e o plano de correção que o Claude escreveu para cada um. Nada é corrigido
 * sem o dono tocar em "Aprovar e corrigir" (docs/05_FLUXOS/CORRECAO_DE_BUGS.md).
 *
 * Por que é intuitivo: o que espera o dono vem primeiro, com o número no topo;
 * cada relato mostra o problema nas palavras de quem relatou, o plano em
 * português do dia a dia, e só dois botões. Recusar pede confirmação.
 */
export default function RelatosBug() {
  const [relatos, setRelatos] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(false);
  const [obs, setObs] = useState({});
  const [decidindo, setDecidindo] = useState(null);
  const [aviso, setAviso] = useState(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    const { data, error } = await listarRelatosBug();
    setErro(Boolean(error));
    setRelatos(ordenarRelatos(data));
    setCarregando(false);
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  async function decidir(relato, aprovar) {
    if (!aprovar && !window.confirm("Recusar este plano? O relato fica registrado e nada é mudado no sistema.")) return;
    setDecidindo(relato.id);
    setAviso(null);
    const { error } = await decidirPlanoRelato(relato.id, aprovar, obs[relato.id]);
    setDecidindo(null);
    if (error) {
      setAviso({ tipo: "erro", texto: error.message || "Não deu para gravar a decisão. Tente de novo." });
      return;
    }
    setAviso({ tipo: "ok", texto: aprovar ? "Aprovado. A correção sai na próxima rodada, de madrugada." : "Plano recusado." });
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
        <p>Não foi possível carregar os relatos de bug.</p>
        <button type="button" className="console__novo" onClick={carregar}>Tentar de novo</button>
      </div>
    );
  }

  const esperando = contarEsperandoDono(relatos);

  return (
    <section className="rbug" aria-label="Relatos de bug">
      <header className="rbug__topo">
        <LuBug size={20} aria-hidden />
        <div>
          <h2 className="rbug__titulo">
            {esperando === 0 ? "Nada esperando você" : esperando === 1 ? "1 relato esperando você" : `${esperando} relatos esperando você`}
          </h2>
          <p className="rbug__sub">
            Toda madrugada o Claude lê os relatos novos e escreve um plano. Ele só corrige o que você aprovar aqui.
          </p>
        </div>
      </header>

      {aviso && <p className={`rbug__aviso rbug__aviso--${aviso.tipo}`} role="status">{aviso.texto}</p>}

      {relatos.length === 0 ? (
        <div className="console__estado">
          <LuCircleCheck size={26} aria-hidden />
          <p>Nenhum relato de bug até agora.</p>
        </div>
      ) : (
        <ul className="rbug__lista">
          {relatos.map((r) => {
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
                    <span className="rbug__rotulo">Plano de correção</span>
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
                  <div className="rbug__decisao">
                    <label className="rbug__rotulo" htmlFor={`obs-${r.id}`}>Quer acrescentar algo ao plano? (opcional)</label>
                    <textarea
                      id={`obs-${r.id}`}
                      className="rbug__obs"
                      rows={2}
                      maxLength={600}
                      value={obs[r.id] ?? ""}
                      onChange={(e) => setObs((o) => ({ ...o, [r.id]: e.target.value }))}
                    />
                    <div className="rbug__botoes">
                      <button type="button" className="rbug__btn" disabled={decidindo === r.id} onClick={() => decidir(r, false)}>
                        Recusar
                      </button>
                      <button type="button" className="rbug__btn rbug__btn--pri" disabled={decidindo === r.id} onClick={() => decidir(r, true)}>
                        {decidindo === r.id ? "Gravando…" : "Aprovar e corrigir"}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
