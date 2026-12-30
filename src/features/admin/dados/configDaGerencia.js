// As chaves de `config` que só a gerência lê (rodada 346, migration 20270522).

import { supabase } from "@/lib/supabase";
import { lerConfig } from "@/lib/dados/mudarConfig";

/**
 * As que têm preço de compra ou dado de fornecedor. São as mesmas da regra de
 * leitura do banco (`fichaTecnicaNaCozinhaSqlGuard.test.js` compara as duas).
 */
export const SO_A_GERENCIA_LE = ["fichas_tecnicas", "fornecedores", "compras", "impostos", "cmv_maximo"];

/**
 * Quem está logado é da gerência ativa AGORA, no cadastro, e não só no token ou na
 * tela? É a mesma conferência da regra do banco: quem foi rebaixado ou desligado com
 * a tela aberta não lê mais estas chaves.
 *
 * @param {(pedido: object) => PromiseLike<any>} [nestaSessao] - prende ao token de outra leitura
 * @returns {Promise<object|null>} `null` quando é; senão, o erro
 */
export async function recusaDaGerencia(nestaSessao = (pedido) => pedido) {
  const { data, error } = await nestaSessao(supabase.rpc("gestao_ativa_no_cadastro"));
  if (error) return error;
  return data === true ? null : { code: "leitura_sem_cargo", message: "só a gerência ativa lê estes dados" };
}

/**
 * `lerConfig` para chaves de `SO_A_GERENCIA_LE`. O banco esconde a chave de quem não
 * pode ler sem dar erro, e "nenhuma linha" pareceria "nenhuma ficha cadastrada". Como
 * elas são fechadas juntas, qualquer uma que venha prova a leitura; não vindo nenhuma,
 * só é vazio de verdade para a gerência ativa.
 */
export async function lerConfigDaGerencia(chaves, tenantId, daCarga) {
  const lido = await lerConfig(chaves, tenantId, daCarga);
  if (lido.error || Object.keys(lido.data).length > 0) return lido;
  const error = await recusaDaGerencia(lido.nestaSessao);
  return error ? { data: null, error, estabelecimento: lido.estabelecimento } : lido;
}
