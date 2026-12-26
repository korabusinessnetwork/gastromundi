import { useLayoutEffect, useRef } from "react";
import "./IndicadorRede.css";

// Quanto do fundo da tela o indicador ocupa (rodada 299). Os avisos fixos do
// computador (Notification.css) sobem para cima dele com esta variável.
const VARIAVEL_OCUPA = "--indicador-rede-ocupa";

// Badge global de estado da conexão (Leva 11 — offline-first).
// Recebe tudo por props (montado dentro do AppProvider, não consome o
// contexto). Some quando está online e sem pendências — presença na tela
// só quando há algo que o operador precisa saber.
//
// Rodada 212 (TD050): `aviso` é o que espera na fila sem estar saindo (a
// mensalidade bloqueada, ou alguém do caixa entrar no aparelho). Desde o ajuste
// da rodada 293 ele também vem sem número (textoDaEspera). Aparece online,
// quando nada está sendo enviado; sem internet, vale a frase da internet.
//
// Rodada 293 (g19): `pendencias` conta as operações da fila, não o que a pessoa
// fez. Uma venda só, sem internet, são seis (a comanda nova, os itens, a venda,
// a receita, a baixa de estoque e a comanda apagada), e o indicador dizia "6
// pedidos guardados para enviar". A frase diz que há o que enviar, sem número.
//
// Rodada 299 (reteste do QA de 24/12): o indicador e o aviso fixo do computador
// ficam os dois presos embaixo, no centro, e o indicador (z-index 9500) cobria a
// última linha do aviso. Enquanto está na tela, o indicador diz quanto do fundo
// ele ocupa (a distância do fundo mais a própria altura, que muda quando a frase
// quebra em mais linhas) na variável --indicador-rede-ocupa da página, e os
// avisos fixos sobem para cima dele. Quando ele some, a variável sai.
export default function IndicadorRede({ online, pendencias = 0, aviso = null, visivel = true }) {
  const esperando = online && pendencias === 0 && Boolean(aviso);
  const naTela = visivel && !(online && pendencias === 0 && !esperando);
  const ref = useRef(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!naTela || !el) return undefined;
    const raiz = document.documentElement;
    const publicar = () => {
      const base = parseFloat(window.getComputedStyle(el).bottom) || 0;
      const ocupa = Math.ceil(base + el.getBoundingClientRect().height);
      raiz.style.setProperty(VARIAVEL_OCUPA, `${ocupa}px`);
    };
    publicar();
    // A frase quebra em outra linha quando a tela estreita ou a fonte chega.
    const observador = typeof ResizeObserver === "function" ? new ResizeObserver(publicar) : null;
    observador?.observe(el);
    return () => {
      observador?.disconnect();
      raiz.style.removeProperty(VARIAVEL_OCUPA);
    };
  }, [naTela]);

  if (!naTela) return null;

  const texto = !online
    ? pendencias > 0
      ? "Sem internet, há pedidos guardados para enviar"
      : "Sem internet, os pedidos ficam guardados aqui"
    : esperando
      ? aviso
      : "Enviando os pedidos guardados...";

  const variante = !online ? "offline" : esperando ? "esperando" : "sincronizando";
  return (
    <div
      ref={ref}
      className={`indicador-rede indicador-rede--${variante}`}
      role="status"
      aria-live="polite"
    >
      <span className="indicador-rede__ponto" aria-hidden="true" />
      {texto}
    </div>
  );
}
