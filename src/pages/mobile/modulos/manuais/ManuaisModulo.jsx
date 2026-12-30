import { useRef } from "react";
import { useNavigate } from "react-router-dom";
import { LuArrowLeft } from "react-icons/lu";
import { useSessao } from "@/context/AppContext";
import Manuais from "@/features/manuais/componentes/Manuais";
import { MODULOS_MAIS, podeVerNoMais } from "@/pages/mobile/pagina/apoio";
import { temTelaMobile } from "@/pages/mobile/modulos/registro";
import "../modulos.css";
import "./ManuaisModulo.css";

/**
 * Os Manuais no celular (rodada 341): a mesma lista, a mesma busca e o mesmo artigo do
 * computador, com o topo das outras telas do Mais.
 *
 * "Ir para" abre a versão do celular da tela, como o cartão dela no Mais (`onAbrirModulo`), e
 * o Voltar de lá é o de sempre. A tela que só existe no computador abre lá, também como os
 * cartões do Mais.
 *
 * Por que é intuitivo: é um cartão no mesmo lugar dos outros, a lista só tem o que é da
 * pessoa, e no fim de cada manual um botão grande leva à tela que ele ensina.
 */
export default function ManuaisModulo({ onVoltar, onAbrirModulo }) {
  const navigate = useNavigate();
  const { currentUser, moduloHabilitado } = useSessao();
  const raiz = useRef(null);

  const irPara = ({ rota, secao }) => {
    const cartao = MODULOS_MAIS.find((m) => m.rota === rota);
    // Configurações entra pela engrenagem do Mais, e não por um cartão (registro.js).
    const chave = cartao?.chave ?? (rota === "/app/configuracoes" ? "configuracoes" : null);
    if (!temTelaMobile(chave) || (cartao && !podeVerNoMais(cartao, currentUser, moduloHabilitado))) {
      navigate(rota, { state: { secao: secao ?? null } });
      return;
    }
    // O botão fica no fim do artigo: sem subir antes, a tela nova abriria já rolada.
    raiz.current?.scrollIntoView?.({ block: "start" });
    onAbrirModulo(chave);
  };

  return (
    <div ref={raiz} className="mod-tela">
      <Manuais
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
