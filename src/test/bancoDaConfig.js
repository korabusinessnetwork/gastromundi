import { guardarTokenDeTeste, tokenDe } from "./sessaoDeTeste";

/**
 * A tabela `config` de mentira, pendurada no mock do Supabase
 * (`createMockSupabase`), com a regra que importa nos testes da leitura vazia
 * (rodadas 236 e 254): sem sessão, ou com a de outro estabelecimento, as linhas
 * somem SEM dar erro, e a gravação vai para o estabelecimento do token.
 *
 * O teste mede o que ficou no BANCO (`banco.t1`), e não qual função a tela
 * chamou. `t1` é o estabelecimento do `mockApp`; `t2`, o outro.
 *
 * `banco.produtos` são os produtos de `t1` como estão no banco, que podem não ser
 * os da tela: só a leitura por categoria, com a mesma regra. Como a API, cada
 * resposta traz no máximo mil, sem avisar que cortou.
 */
const copiar = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

export function instalarBancoDaConfig(sb) {
  let token = null;
  const banco = {
    t1: {},
    t2: {},
    produtos: [],
    /** Quantas vezes algo foi gravado. */
    gravacoes: 0,
    /** Troca a resposta da próxima leitura ou gravação: `(responder) => resposta`. */
    aoLer: null,
    aoGravar: null,
    entrar(tenantId) {
      token = tenantId && tokenDe({ tenantId, cargo: "admin", authId: `auth-${tenantId}` });
      if (token && typeof window !== "undefined") guardarTokenDeTeste(token);
    },
    /** O login venceu e a renovação falhou. O token vencido continua guardado no navegador. */
    vencerLogin() { token = null; },
  };
  const donoDe = (t) => (t ? JSON.parse(atob(t.split(".")[1])).app_metadata.tenant_id : null);
  const comTroca = (nome, responder) => {
    const troca = banco[nome];
    if (!troca) return responder();
    banco[nome] = null;
    return troca(responder);
  };

  sb.auth.getSession.mockImplementation(() => Promise.resolve({ data: { session: token ? { access_token: token } : null }, error: null }));
  sb.setTableHandler("config", ({ method, args }) => {
    const pedido = sb.calls.slice(sb.calls.findLastIndex((c) => c.table === "config" && c.method === method)).filter((c) => c.table === "config");
    const preso = pedido.find((c) => c.method === "setHeader")?.args[1].replace("Bearer ", "");
    const linhas = banco[donoDe(preso ?? token)];
    if (method === "upsert") {
      return comTroca("aoGravar", () => {
        if (!linhas) return { data: null, error: { code: "42501", message: "row-level security" } };
        banco.gravacoes += 1;
        linhas[args[0].key] = copiar(args[0].value);
        return { data: null, error: null };
      });
    }
    const filtro = pedido.find((c) => c.method === "in" || c.method === "eq");
    const chaves = [filtro.args[1]].flat();
    return comTroca("aoLer", () => {
      const achadas = chaves.filter((k) => linhas && k in linhas).map((key) => ({ key, value: copiar(linhas[key]) }));
      const uma = pedido.find((c) => c.method === "single" || c.method === "maybeSingle");
      if (!uma) return { data: achadas, error: null };
      const nenhuma = achadas.length === 0 && uma.method === "single";
      return { data: achadas[0] ?? null, error: nenhuma ? { code: "PGRST116", message: "no rows" } : null };
    });
  });
  sb.setTableHandler("products", ({ method }) => {
    if (method !== "select") return undefined;
    const pedido = sb.calls.slice(sb.calls.findLastIndex((c) => c.table === "products" && c.method === "select")).filter((c) => c.table === "products");
    const preso = pedido.find((c) => c.method === "setHeader")?.args[1].replace("Bearer ", "");
    const categoria = pedido.find((c) => c.method === "eq" && c.args[0] === "category")?.args[1];
    const [de, ate] = pedido.find((c) => c.method === "range")?.args ?? [0, Infinity];
    const visiveis = donoDe(preso ?? token) === "t1" ? banco.produtos : [];
    const achados = visiveis.filter((p) => categoria === undefined || p.category === categoria);
    return { data: copiar(achados.slice(de, Math.min(ate + 1, de + 1000))), error: null };
  });
  banco.entrar("t1");
  return banco;
}
