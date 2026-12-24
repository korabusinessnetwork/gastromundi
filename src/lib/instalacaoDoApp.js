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
 * Esta página registra o service worker? A de cliente nunca o instala. Onde ele já está
 * (aparelho da equipe, ou cliente que abriu o cardápio antes desta regra), ela continua
 * registrando, porque é o registro que busca a versão nova.
 *
 * @param {{ caminho: string, jaInstalado: boolean, noHostDasPautas?: boolean }} onde
 */
export function cuidaDoAppInstalado({ caminho, jaInstalado, noHostDasPautas = false }) {
  return !noHostDasPautas && (jaInstalado || !ehPaginaDeCliente(caminho));
}
