/**
 * Quem instala o sistema no aparelho (o service worker, que guarda o app inteiro para
 * abrir sem internet).
 *
 * É da equipe. O cardápio online e a página do QR Code da mesa são do cliente, no plano
 * de dados dele: instalar baixaria o PDV inteiro, e o que fica guardado responde depois
 * por qualquer página do mesmo endereço. Quem tinha aberto o cardápio online lia o QR
 * Code da mesa e caía no login da equipe (rodada 301, ajuste 2). O cardápio não depende
 * dele: a sacola e Meus pedidos moram no localStorage, e sem internet ele já não abria os
 * produtos.
 *
 * `main.jsx` decide antes de as rotas existirem, por isso a conta é pelo endereço.
 */
export function ehPaginaDeCliente(caminho) {
  return /^\/(cardapio(\/|$)|mesa\/)/i.test(String(caminho ?? ""));
}

/**
 * Esta página registra o service worker, com a troca de versão junto? Só as da equipe.
 *
 * @param {{ caminho: string, noHostDasPautas?: boolean }} onde
 */
export function cuidaDoAppInstalado({ caminho, noHostDasPautas = false }) {
  return !noHostDasPautas && !ehPaginaDeCliente(caminho);
}

/**
 * Onde o app já está instalado (aparelho da equipe, ou cliente que abriu o cardápio antes
 * desta regra), a página de cliente só manda buscar a versão nova, para o aparelho não
 * ficar preso na velha. Ela espera e entra quando as abas se fecham.
 *
 * Trocar daqui, não: o app instalado é um só por endereço, e a página da mesa esquecida
 * numa aba de trás recarregaria a Frente de Caixa em uso, com o pedido que ainda não foi
 * lançado. Nunca lança.
 *
 * @param {{ caminho: string, servico?: ServiceWorkerContainer }} onde
 */
export async function buscarVersaoNova({ caminho, servico = globalThis.navigator?.serviceWorker }) {
  if (!ehPaginaDeCliente(caminho) || !servico) return;
  try {
    const registro = await servico.getRegistration();
    await registro?.update();
  } catch {
    // Sem internet, ou o navegador não deixa: o aparelho segue com a versão que tem.
  }
}
