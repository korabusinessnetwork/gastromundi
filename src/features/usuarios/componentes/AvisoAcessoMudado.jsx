import { useLayoutEffect, useRef, useState } from "react";
import { LuShieldAlert } from "react-icons/lu";
import "./AvisoAcessoMudado.css";

// Os avisos que também moram no alto da tela (ajuste da revisão da rodada 300):
// o do pedido novo do delivery, o da internet que voltou, o da carga que falhou
// e o aviso curto do canto. O de acesso, que só sai com Entendi, cobria o cartão
// do pedido. Agora ele desce para baixo deles, com 8 px de folga, e volta ao alto
// quando eles saem. O de versão nova e os avisos fixos moram no pé e não mudam.
const AVISOS_DO_ALTO = ".aviso-delivery, .aviso-internet-voltou, .aviso-falha-carga, .notification";
const FOLGA = 8;

/**
 * Onde o aviso começa: logo abaixo do aviso do alto que está na mesma faixa da
 * tela, ou `null` (o lugar de sempre, no CSS) quando não há nenhum. Mede de novo
 * quando a página muda (um aviso entra, sai ou troca de texto) e quando a janela
 * muda de tamanho, no máximo uma vez por quadro.
 */
function useTopoLivre(ativo, ref) {
  const [topo, setTopo] = useState(null);
  useLayoutEffect(() => {
    if (!ativo) return undefined;
    const agendar = window.requestAnimationFrame?.bind(window) ?? ((fn) => setTimeout(fn, 16));
    const cancelar = window.cancelAnimationFrame?.bind(window) ?? clearTimeout;
    let pedido = null;
    const medir = () => {
      pedido = null;
      const eu = ref.current?.getBoundingClientRect();
      if (!eu) return;
      let fundo = 0;
      for (const outro of document.querySelectorAll(AVISOS_DO_ALTO)) {
        const caixa = outro.getBoundingClientRect();
        // Fora da tela, ou em outra faixa: o aviso curto do canto, numa tela
        // larga, fica ao lado e não empurra nada.
        if (!caixa.height || caixa.right <= eu.left || caixa.left >= eu.right) continue;
        fundo = Math.max(fundo, caixa.bottom);
      }
      const novo = fundo > 0 ? Math.ceil(fundo + FOLGA) : null;
      setTopo((atual) => (atual === novo ? atual : novo));
    };
    const medirDepois = () => { if (pedido === null) pedido = agendar(medir); };
    medir();
    const observador = typeof MutationObserver === "function" ? new MutationObserver(medirDepois) : null;
    observador?.observe(document.body, { childList: true, subtree: true, characterData: true });
    window.addEventListener("resize", medirDepois);
    return () => {
      observador?.disconnect();
      window.removeEventListener("resize", medirDepois);
      if (pedido !== null) cancelar(pedido);
    };
  }, [ativo, ref]);
  return topo;
}

/**
 * O aviso de que o cargo ou o acesso de quem está logado mudou (rodada 300).
 *
 * Quem desenha é a sessão, por fora das rotas: a tela de onde a pessoa saiu já
 * foi desmontada quando a rota protegida a manda para outra, e a frase tem de
 * aparecer na tela seguinte, seja ela a primeira que o cargo novo abre, seja o
 * login (o cadastro desligado). Fica até a pessoa tocar em Entendi; não some
 * sozinho, porque quem estava atendendo pode não ter olhado para a tela.
 *
 * Por que é intuitivo: uma frase diz o que aconteceu, com o nome do cargo novo,
 * e explica por que o menu e a tela mudaram; o único botão só tira o aviso. E
 * nunca esconde outro aviso: o pedido novo do delivery continua à vista e com o
 * toque livre, com este logo abaixo.
 */
export default function AvisoAcessoMudado({ mensagem, onFechar }) {
  const ref = useRef(null);
  const topo = useTopoLivre(Boolean(mensagem), ref);
  if (!mensagem) return null;
  return (
    <div
      ref={ref}
      className="aviso-acesso"
      role="alert"
      style={{ "--aviso-acesso-topo": topo === null ? undefined : `${topo}px` }}
    >
      <LuShieldAlert size={20} className="aviso-acesso__icone" aria-hidden="true" />
      <span className="aviso-acesso__texto">{mensagem}</span>
      <button type="button" className="aviso-acesso__btn" onClick={onFechar}>Entendi</button>
    </div>
  );
}
