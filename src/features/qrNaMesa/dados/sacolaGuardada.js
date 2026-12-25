// O que o cliente está escolhendo na mesa, guardado no celular dele (rodada 310): recarregar
// a página ou fechar o navegador sem querer não perde o pedido. Uma por mesa, e nada da
// identidade do estabelecimento entra aqui.
import { abrirSacola } from "@/features/qrNaMesa/regras/sacolaDaMesa";

const chaveDe = (codigo) => `kora.mesa.${codigo}`;

export function lerSacola(codigo) {
  try {
    return abrirSacola(localStorage.getItem(chaveDe(codigo)));
  } catch {
    return abrirSacola(null);
  }
}

export function guardarSacola(codigo, sacola) {
  try {
    localStorage.setItem(chaveDe(codigo), JSON.stringify(sacola));
  } catch {
    // Sem lugar para guardar (aba privada): vale enquanto a página estiver aberta.
  }
}
