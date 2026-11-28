// Há quanto tempo a comanda está aberta, e o tom da etiqueta: "agora" (verde),
// "normal" (apagado), "alerta" (âmbar, de 30 a 59 min) e "atraso" (vermelho,
// uma hora ou mais). As cores moram no CSS da grade, por modificador.
//
// A partir de um dia o tempo conta em dias: "2045h" não se lê de relance, e
// a etiqueta larga empurrava o cartão para fora no monitor de 1024 px.
export function tempoDaComanda(dataIso, agora = Date.now()) {
  if (!dataIso) return { label: "", tom: "normal" };
  const m = Math.floor((agora - new Date(dataIso).getTime()) / 60000);
  if (m < 1) return { label: "agora", tom: "agora" };
  if (m < 30) return { label: `${m}min`, tom: "normal" };
  if (m < 60) return { label: `${m}min`, tom: "alerta" };
  const h = Math.floor(m / 60);
  if (h >= 24) {
    const d = Math.floor(h / 24);
    return { label: `${d} ${d === 1 ? "dia" : "dias"}`, tom: "atraso" };
  }
  const r = m % 60;
  return { label: `${h}h${r > 0 ? `${r}min` : ""}`, tom: "atraso" };
}
