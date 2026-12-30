import { useLayoutEffect, useRef, useState } from "react";
import { LuShieldAlert } from "react-icons/lu";
import { lugarDoAvisoDeAcesso } from "@/features/usuarios/regras/lugarDoAvisoDeAcesso";
import "./AvisoAcessoMudado.css";

// Os outros avisos da tela (ajuste da revisão da rodada 300 e ajuste 2 da
// integração). No alto: o pedido novo do delivery, a frase do pedido da mesa que o
// celular espera a pessoa ler (rodada 340), a internet que voltou, a carga
// que falhou, o aviso curto do canto, as vendas guardadas e o selo delas, e o
// toast do PDV, que fica sempre na página e só conta quando está à vista. No pé:
// a versão nova, os avisos fixos, o indicador de rede e a impressora. O de
// acesso, que só sai com Entendi, cobria o cartão do pedido, o título e o
// Recolher das vendas guardadas e o toast; e, descendo, podia cair em cima dos
// do pé. Onde ele fica está em lugarDoAvisoDeAcesso.js.
const OUTROS_AVISOS = [
  ".aviso-delivery", ".aviso-internet-voltou", ".aviso-falha-carga", ".notification", ".aviso-por-ler",
  ".aviso-vendas-guardadas", ".aviso-vendas-guardadas-selo", ".pdv__toast--flutuante.pdv__toast--visivel",
  ".aviso-versao", ".notification-fixos", ".indicador-rede", ".aviso-impressao-ponte",
].join(", ");
// O que se toca nos outros avisos, e que o de acesso evita cobrir quando não há lugar livre.
const ACOES = "button, input, select, textarea, a[href], [role='button']";

/** A parte de `caixa` que aparece dentro de `moldura` (o aviso das vendas guardadas rola), ou `null`. */
function recorte(caixa, moldura) {
  const top = Math.max(caixa.top, moldura.top);
  const bottom = Math.min(caixa.bottom, moldura.bottom);
  const left = Math.max(caixa.left, moldura.left);
  const right = Math.min(caixa.right, moldura.right);
  return bottom > top && right > left ? { top, bottom, left, right } : null;
}

const camada = (el) => Number.parseInt(window.getComputedStyle(el).zIndex, 10) || 0;

/** Os outros avisos à vista, com os botões e campos de cada um, e se moram por cima deste. */
function avisosNaTela(eu) {
  const avisos = [];
  const minhaCamada = camada(eu);
  for (const outro of document.querySelectorAll(OUTROS_AVISOS)) {
    if (eu.contains(outro) || outro.contains(eu)) continue;
    const caixa = outro.getBoundingClientRect();
    if (!caixa.height || !caixa.width) continue;
    const acoes = [];
    for (const acao of outro.matches(ACOES) ? [outro] : outro.querySelectorAll(ACOES)) {
      const parte = recorte(acao.getBoundingClientRect(), caixa);
      if (parte) acoes.push(parte);
    }
    avisos.push({ caixa, acoes, porCima: camada(outro) > minhaCamada });
  }
  return avisos;
}

const LUGAR_DE_SEMPRE = { topo: null, esquerda: null };

/**
 * Onde o aviso fica (`null` é o lugar de sempre, no CSS). Mede de novo quando
 * a página muda (um aviso entra, sai, troca de texto ou de classe, como o toast
 * do PDV que aparece), quando uma transição termina, quando algo rola (o aviso
 * das vendas guardadas) e quando a janela muda de tamanho, no máximo uma vez
 * por quadro, e só enquanto o aviso está na tela.
 */
function useLugarLivre(ativo, ref) {
  const [lugar, setLugar] = useState(LUGAR_DE_SEMPRE);
  // O lugar em uso, para a medida (que roda fora do desenho) comparar.
  const lugarRef = useRef(LUGAR_DE_SEMPRE);
  // O topo de sempre (16 px mais a área segura do aparelho), lido do próprio
  // aviso quando ele está no lugar de sempre.
  const topoPadraoRef = useRef(16);
  useLayoutEffect(() => {
    if (!ativo) return undefined;
    const agendar = window.requestAnimationFrame?.bind(window) ?? ((fn) => setTimeout(fn, 16));
    const cancelar = window.cancelAnimationFrame?.bind(window) ?? clearTimeout;
    let pedido = null;
    const medir = () => {
      pedido = null;
      const el = ref.current;
      const eu = el?.getBoundingClientRect();
      if (!eu?.height) return;
      if (lugarRef.current.topo === null) topoPadraoRef.current = eu.top;
      const novo = lugarDoAvisoDeAcesso({
        largura: eu.width,
        altura: eu.height,
        telaLargura: document.documentElement.clientWidth || window.innerWidth,
        telaAltura: window.innerHeight,
        topoPadrao: topoPadraoRef.current,
        avisos: avisosNaTela(el),
      });
      const atual = lugarRef.current;
      if (atual.topo === novo.topo && atual.esquerda === novo.esquerda) return;
      lugarRef.current = novo;
      setLugar(novo);
    };
    const medirDepois = () => { if (pedido === null) pedido = agendar(medir); };
    medir();
    const observador = typeof MutationObserver === "function" ? new MutationObserver(medirDepois) : null;
    observador?.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class"] });
    window.addEventListener("resize", medirDepois);
    document.addEventListener("transitionend", medirDepois, true);
    document.addEventListener("scroll", medirDepois, true);
    return () => {
      observador?.disconnect();
      window.removeEventListener("resize", medirDepois);
      document.removeEventListener("transitionend", medirDepois, true);
      document.removeEventListener("scroll", medirDepois, true);
      if (pedido !== null) cancelar(pedido);
    };
  }, [ativo, ref]);
  return lugar;
}

/**
 * O aviso de que o cargo ou o acesso de quem está logado mudou (rodada 300).
 *
 * Quem desenha é a sessão, por fora das rotas: a tela de onde a pessoa saiu já
 * foi desmontada quando a rota protegida a manda para outra, e a frase tem de
 * aparecer na tela seguinte, seja ela a primeira que o cargo novo abre, seja o
 * login (o cadastro desligado). Fica até a pessoa tocar em Entendi; não some
 * sozinho, porque quem estava atendendo pode não ter olhado para a tela. O de cargo
 * mudado também não some com o F5: a sessão o guarda na aba
 * (avisoDeAcessoGuardado.js, reteste 3 pela tela).
 *
 * Por que é intuitivo: uma frase diz o que aconteceu, com o nome do cargo novo,
 * e explica por que o menu e a tela mudaram; o único botão só tira o aviso. E
 * foge dos outros avisos: desce para baixo dos do alto ou vai para o lado das
 * vendas guardadas; quando a tela não tem lugar livre (o celular pequeno cheio
 * de avisos), fica por cima de texto, e não dos botões deles.
 */
export default function AvisoAcessoMudado({ mensagem, onFechar }) {
  const ref = useRef(null);
  const { topo, esquerda } = useLugarLivre(Boolean(mensagem), ref);
  if (!mensagem) return null;
  return (
    <div
      ref={ref}
      className={`aviso-acesso${esquerda === null ? "" : " aviso-acesso--ao-lado"}`}
      role="alert"
      style={{
        "--aviso-acesso-topo": topo === null ? undefined : `${topo}px`,
        "--aviso-acesso-esquerda": esquerda === null ? undefined : `${esquerda}px`,
      }}
    >
      <LuShieldAlert size={20} className="aviso-acesso__icone" aria-hidden="true" />
      <span className="aviso-acesso__texto">{mensagem}</span>
      <button type="button" className="aviso-acesso__btn" onClick={onFechar}>Entendi</button>
    </div>
  );
}
