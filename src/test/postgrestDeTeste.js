import { createClient } from "@supabase/supabase-js";

// O supabase-js de verdade falando com um PostgREST de mentira (ajuste da rodada 291).
// Serve para o defeito que só aparece no endereço do pedido: o valor que o cliente não
// escapa e o endereço comprido demais. Com o `from` de mentira, os dois passam calados.

/** Um limite apertado para o endereço: o servidor de verdade recusa por volta disso. */
const MAIOR_ENDERECO = 8000;

/**
 * A lista de `in.(...)` como o PostgREST 12 a lê: entre aspas, com a barra invertida
 * escapando a letra seguinte, ou crua até a vírgula ou o parêntese. O que sobra depois
 * do parêntese que fecha é ignorado sem erro, e é isso que faz a lista encolher calada.
 */
function lerListaDoIn(texto) {
  let resto = texto.replace(/^\(\s*/, "");
  const valores = [];
  for (;;) {
    const entreAspas = /^"((?:[^"\\]|\\[\s\S])*)"(?=[,)]|$)/.exec(resto);
    const cru = entreAspas ? null : /^[^,)]*/.exec(resto);
    valores.push(entreAspas ? entreAspas[1].replace(/\\([\s\S])/g, "$1") : cru[0]);
    resto = resto.slice((entreAspas ?? cru)[0].length);
    if (!resto.startsWith(",")) return valores;
    resto = resto.slice(1);
  }
}

const responder = (corpo, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });

/**
 * @param {Record<string, object[]>} tabelas  tabela -> linhas; lida a cada pedido
 * @returns {{ cliente: object, pedidos: URL[] }}
 */
export function criarPostgrestDeTeste(tabelas) {
  const pedidos = [];
  const cliente = createClient("http://supabase.teste.invalid", "chave-de-teste", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (endereco) => {
        const url = new URL(String(endereco));
        pedidos.push(url);
        if (url.href.length > MAIOR_ENDERECO) return new Response("Bad Request", { status: 400 });
        let linhas = tabelas[url.pathname.split("/").at(-1)] ?? [];
        for (const [coluna, filtro] of url.searchParams) {
          if (filtro.startsWith("in.")) {
            const pedidas = new Set(lerListaDoIn(filtro.slice(3)));
            linhas = linhas.filter((l) => pedidas.has(l[coluna]));
          } else if (filtro.startsWith("eq.")) {
            linhas = linhas.filter((l) => String(l[coluna]) === filtro.slice(3));
          }
        }
        const de = Number(url.searchParams.get("offset") ?? 0);
        const quantas = Number(url.searchParams.get("limit") ?? Infinity);
        return responder(linhas.slice(de, de + quantas));
      },
    },
  });
  return { cliente, pedidos };
}
