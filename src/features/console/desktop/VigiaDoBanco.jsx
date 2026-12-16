import { useState, useEffect, useCallback } from "react";
import { LuShieldCheck, LuShieldAlert, LuClock, LuLoaderCircle, LuRefreshCw, LuTriangleAlert } from "react-icons/lu";
import { lerVigiaDoBanco } from "@/features/console/dados/vigia";
import { resumirVigia } from "@/features/console/regras/vigia";
import "./VigiaDoBanco.css";

/**
 * Bloco "Vigia do banco" do Dashboard do Console (X-16 da revisão de
 * 2026-12). Todo dia o banco se compara com o que as atualizações registradas
 * deixaram; aqui o dono vê se alguém mudou alguma coisa por fora.
 *
 * Por que é intuitivo (Princípio nº 1): a primeira linha responde "está tudo
 * certo?" com um selo verde ou vermelho. Quando há mudança, a lista diz o quê,
 * o que aconteceu (mudou, apareceu, sumiu) e quando, e o texto diz o que fazer.
 * Se a conferência parou ou nunca rodou, o bloco diz onde ligar, em vez de
 * mostrar um "tudo certo" que ninguém conferiu.
 */
export default function VigiaDoBanco() {
  const [leitura, setLeitura] = useState({ carregando: true, dados: null, erro: null });

  const carregar = useCallback((valendo = () => true) => {
    setLeitura({ carregando: true, dados: null, erro: null });
    lerVigiaDoBanco().then(({ data, error }) => {
      if (valendo()) setLeitura({ carregando: false, dados: data, erro: error });
    });
  }, []);

  useEffect(() => {
    let vivo = true;
    carregar(() => vivo);
    return () => { vivo = false; };
  }, [carregar]);

  return (
    <section className="cvigia" aria-labelledby="cvigia-titulo">
      <h2 id="cvigia-titulo" className="cvigia__titulo">Vigia do banco</h2>
      {leitura.carregando
        ? (
          <p className="cvigia__estado" role="status">
            <LuLoaderCircle size={18} className="cvigia__spin" aria-hidden /> Conferindo o banco…
          </p>
        )
        : <Resultado resumo={resumirVigia(leitura)} aoTentarDeNovo={() => carregar()} />}
    </section>
  );
}

function Resultado({ resumo, aoTentarDeNovo }) {
  const Icone = { ok: LuShieldCheck, divergencia: LuShieldAlert, parada: LuClock, nunca: LuClock, erro: LuTriangleAlert }[resumo.situacao];
  return (
    <div className={`cvigia__cartao cvigia__cartao--${resumo.situacao}`} role={resumo.situacao === "divergencia" ? "alert" : "status"}>
      <div className="cvigia__cabeca">
        <span className="cvigia__icone" aria-hidden><Icone size={22} /></span>
        <div className="cvigia__texto">
          <strong className="cvigia__resumo">{resumo.titulo}</strong>
          <span className="cvigia__detalhe">{resumo.detalhe}</span>
          {resumo.aviso && <span className="cvigia__detalhe cvigia__detalhe--aviso">{resumo.aviso}</span>}
        </div>
        {resumo.situacao === "erro" && (
          <button type="button" className="cvigia__botao" onClick={aoTentarDeNovo}>
            <LuRefreshCw size={16} aria-hidden /> Tentar de novo
          </button>
        )}
      </div>

      {resumo.itens.length > 0 && (
        <ul className="cvigia__lista">
          {resumo.itens.map((item) => (
            <li key={item.chave} className="cvigia__item">
              <span className={`cvigia__selo cvigia__selo--${item.situacao.toLowerCase()}`}>{item.situacao}</span>
              <code className="cvigia__objeto">{item.objeto}</code>
              <span className="cvigia__quando">{item.quando}</span>
            </li>
          ))}
          {resumo.alem > 0 && (
            <li className="cvigia__item cvigia__item--alem">
              {resumo.alem === 1 ? "E mais 1 mudança." : `E mais ${resumo.alem} mudanças.`}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
