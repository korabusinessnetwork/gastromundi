import { useNavigate } from "react-router-dom";
import { LuSettings2, LuChevronRight } from "react-icons/lu";
import "./FaltaConfigurar.css";

/**
 * Quadro "Falta configurar" (pedido do dono, 2026-12-05): tudo o que o
 * estabelecimento ainda precisa preencher, para o dono e o gerente. Cada item
 * é um botão que leva à tela que resolve. Sem pendência, não aparece: tela
 * limpa é o sinal de que está tudo configurado.
 *
 * Por que é intuitivo: diz o assunto, o que fazer e por quê, na língua do
 * balcão, e o caminho é um toque.
 */
export default function FaltaConfigurar({ pendencias, compacto = false, aoEscolher }) {
  if (!pendencias?.length) return null;
  return <Quadro pendencias={pendencias} compacto={compacto} aoEscolher={aoEscolher} />;
}

function Quadro({ pendencias, compacto, aoEscolher }) {
  const navigate = useNavigate();
  const n = pendencias.length;
  return (
    <section className={`falta-config${compacto ? " falta-config--compacto" : ""}`} aria-labelledby="falta-config-titulo">
      <h2 id="falta-config-titulo" className="falta-config__titulo">
        <LuSettings2 size={18} aria-hidden="true" />
        Falta configurar <span className="falta-config__contagem">{n}</span>
      </h2>
      <ul className="falta-config__lista">
        {pendencias.map((p) => (
          <li key={p.chave}>
            <button
              type="button"
              className="falta-config__item"
              onClick={() => { aoEscolher?.(); navigate(p.destino); }}
            >
              <span className="falta-config__texto">
                <span className="falta-config__assunto">{p.assunto}</span>
                <b>{p.titulo}</b>
                <span className="falta-config__detalhe">{p.texto}</span>
              </span>
              <LuChevronRight size={18} aria-hidden="true" className="falta-config__seta" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
