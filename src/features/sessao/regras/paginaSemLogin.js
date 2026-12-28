import { matchPath } from "react-router-dom";

// O cardápio online e a página do QR Code da mesa abrem em qualquer endereço. As
// outras são do site da Kora, e só existem nele: no endereço do estabelecimento, levam
// ao login. O teste compara com as rotas de verdade: página nova aberta a visitante tem
// de entrar aqui.
const DO_CLIENTE = ["/cardapio", "/mesa/:codigo"];
const SITE = ["/", "/demo", "/entrar", "/criar-conta", "/comecar", "/patchnotes"];

/**
 * Esta página é aberta a qualquer visitante e não usa o login do estabelecimento?
 *
 * Ela divide o navegador, e o token, com quem está trabalhando em outra aba. Por
 * isso não abre a sessão, não conta a inatividade e não encerra nada (ajuste final
 * da rodada 235).
 *
 * @param {string} caminho - `window.location.pathname`
 * @param {boolean} noApex - o endereço é o do site da Kora
 * @returns {boolean}
 */
export function paginaSemLogin(caminho, noApex) {
  return [...DO_CLIENTE, ...(noApex ? SITE : [])].some((path) => matchPath(path, caminho) !== null);
}
