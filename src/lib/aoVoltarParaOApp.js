// Roda `fn` quando a pessoa volta para o app (a aba fica visível de novo), no
// máximo uma vez a cada `intervaloMs`. Serve para buscar de novo o que não
// chega em tempo real: a aba do PDV e do celular do garçom fica aberta o turno
// inteiro. Falha (sem internet) é engolida: fica valendo o que já estava na tela.
// Devolve a função que desliga o ouvinte.
export function aoVoltarParaOApp(fn, { doc = globalThis.document, agora = Date.now, intervaloMs = 60_000 } = {}) {
  if (!doc || typeof fn !== "function") return () => {};
  let ultima = agora();
  const ouvinte = () => {
    if (doc.visibilityState !== "visible") return;
    const t = agora();
    if (t - ultima < intervaloMs) return;
    ultima = t;
    try {
      Promise.resolve(fn()).catch(() => {});
    } catch {
      // idem: falha síncrona não derruba a tela
    }
  };
  doc.addEventListener("visibilitychange", ouvinte);
  return () => doc.removeEventListener("visibilitychange", ouvinte);
}
