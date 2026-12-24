import "./IndicadorRede.css";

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
export default function IndicadorRede({ online, pendencias = 0, aviso = null, visivel = true }) {
  if (!visivel) return null;
  const esperando = online && pendencias === 0 && Boolean(aviso);
  if (online && pendencias === 0 && !esperando) return null;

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
      className={`indicador-rede indicador-rede--${variante}`}
      role="status"
      aria-live="polite"
    >
      <span className="indicador-rede__ponto" aria-hidden="true" />
      {texto}
    </div>
  );
}
