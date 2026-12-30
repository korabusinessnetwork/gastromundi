import { MODULOS_MAIS, podeVerNoMais } from "@/pages/mobile/pagina/apoio";
import { temTelaMobile } from "@/pages/mobile/modulos/registro";

/**
 * A chave da versão do celular desta tela, a do cartão dela no Mais; nula quando ela só existe no
 * computador ou quando a pessoa não vê o cartão.
 */
export function versaoDoCelular(rota, usuario, moduloHabilitado) {
  // Configurações entra pela engrenagem do Mais, e não por um cartão (registro.js).
  if (rota === "/app/configuracoes") return "configuracoes";
  const cartao = MODULOS_MAIS.find((m) => m.rota === rota);
  return cartao && temTelaMobile(cartao.chave) && podeVerNoMais(cartao, usuario, moduloHabilitado) ? cartao.chave : null;
}
