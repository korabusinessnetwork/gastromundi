import { useRef } from "react";
import { useNavigate } from "react-router-dom";
import { LuArrowLeft } from "react-icons/lu";
import { useSessao } from "@/context/AppContext";
import Manuais from "@/features/manuais/componentes/Manuais";
import { fimNoCelular } from "@/features/manuais/regras/fimNoCelular";
import { versaoDoCelular } from "./versaoDoCelular";
import "../modulos.css";
import "./ManuaisModulo.css";

/**
 * Os Manuais no celular (rodada 341): a mesma lista, a mesma busca e o mesmo artigo do
 * computador, com o topo das outras telas do Mais.
 *
 * "Ir para" abre a versão do celular da tela, como o cartão dela no Mais (`onAbrirModulo`), só
 * quando ela faz o que o manual ensina (`fimNoCelular.js`), e o Voltar de lá é o de sempre.
 * Quando não faz, ou quando a tela só existe no computador, o fim do artigo diz isso antes do
 * toque, com as palavras que os cartões do Mais usam nesse caso, e o botão abre a tela do
 * computador.
 *
 * Abertos pelo aviso Caixa fechado (rodada 347), `caixaFechado` diz que as outras telas do celular estão cobertas por ele: o
 * fim do artigo fala isso no lugar do botão, e o botão aparece se o caixa abrir com a pessoa lendo.
 *
 * Por que é intuitivo: é um cartão no mesmo lugar dos outros, a lista só tem o que é da
 * pessoa, e o botão do fim de cada manual leva à tela em que os passos funcionam, dizendo antes
 * quando ela é a do computador.
 */
export default function ManuaisModulo({ onVoltar, onAbrirModulo, caixaFechado = false }) {
  const navigate = useNavigate();
  const { currentUser, moduloHabilitado } = useSessao();
  const raiz = useRef(null);

  const versao = (rota) => versaoDoCelular(rota, currentUser, moduloHabilitado);
  const irPara = ({ rota, secao, noComputador }) => {
    if (noComputador) {
      navigate(rota, { state: { secao: secao ?? null } });
      return;
    }
    // O botão fica no fim do artigo: sem subir antes, a tela nova abriria já rolada.
    raiz.current?.scrollIntoView?.({ block: "start" });
    onAbrirModulo(versao(rota));
  };

  return (
    <div ref={raiz} className="mod-tela">
      <Manuais
        telaDoFim={(artigo) => fimNoCelular(artigo, currentUser, (rota) => versao(rota) !== null, { caixaFechado })}
        onIrPara={irPara}
        cabecalho={
          <header className="mod-header manuais-modulo__topo">
            <div className="mod-header__textos">
              <h1 className="mod-header__titulo">Manuais</h1>
              <p className="mod-header__subtitulo">Passo a passo das telas</p>
            </div>
            <button type="button" className="mod-header__voltar" onClick={onVoltar} aria-label="Voltar">
              <LuArrowLeft aria-hidden="true" />
            </button>
          </header>
        }
      />
    </div>
  );
}
