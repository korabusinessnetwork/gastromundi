// Checagem de versão nova do app (PWA).
//
// O service worker só pergunta ao servidor se há versão nova quando a página
// carrega. No PDV e no celular do garçom a aba fica aberta o turno inteiro, e
// um deploy feito de tarde só chegava a quem fechasse e abrisse o app. Aqui a
// pergunta também acontece quando a pessoa volta para o app (a aba fica
// visível de novo), no máximo uma vez a cada 5 minutos. Com o `autoUpdate` do
// vite-plugin-pwa, achando versão nova o app recarrega sozinho nesse momento,
// que é quando a pessoa acabou de voltar e ainda não começou a mexer.

const INTERVALO_MINIMO_MS = 5 * 60 * 1000;

/**
 * @param {ServiceWorkerRegistration|undefined} registro
 * @param {{ doc?: Document, agora?: () => number, intervaloMs?: number }} [opcoes]
 */
export function instalarChecagemDeVersao(registro, { doc = globalThis.document, agora = Date.now, intervaloMs = INTERVALO_MINIMO_MS } = {}) {
  if (!registro || typeof registro.update !== "function" || !doc) return;
  let ultima = agora();
  doc.addEventListener("visibilitychange", () => {
    if (doc.visibilityState !== "visible") return;
    const t = agora();
    if (t - ultima < intervaloMs) return;
    ultima = t;
    // Sem internet a checagem falha; o app segue com a versão que tem.
    Promise.resolve(registro.update()).catch(() => {});
  });
}
