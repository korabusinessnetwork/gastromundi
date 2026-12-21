import "./IndicadorRede.css";

// Badge global de estado da conexão (Leva 11 — offline-first).
// Recebe tudo por props (montado dentro do AppProvider, não consome o
// contexto). Some quando está online e sem pendências — presença na tela
// só quando há algo que o operador precisa saber.
//
// Rodada 212 (TD050): `aviso` é o que espera na fila sem estar saindo (a
// mensalidade bloqueada, ou alguém do caixa entrar no aparelho), com o número de
// registros. Aparece online, quando nada está sendo enviado; sem internet, vale
// a frase da internet.
export default function IndicadorRede({ online, pendencias = 0, aviso = null, visivel = true }) {
  if (!visivel) return null;
  const esperando = online && pendencias === 0 && Boolean(aviso);
  if (online && pendencias === 0 && !esperando) return null;

  const texto = !online
    ? pendencias > 0
      ? `Sem internet, ${pendencias} ${pendencias === 1 ? "pedido guardado" : "pedidos guardados"} para enviar`
      : "Sem internet, os pedidos ficam guardados aqui"
    : esperando
      ? aviso
      : `Enviando ${pendencias} ${pendencias === 1 ? "pedido guardado" : "pedidos guardados"}...`;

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
