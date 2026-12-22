// A prova de que uma leitura que voltou vazia é vazia de verdade (rodada 236).
//
// O banco esconde linha SEM dar erro em quatro casos: sem sessão (vencida, com a
// renovação falhando, o supabase-js segue com a chave anônima), com a sessão de
// outro estabelecimento (outra aba entrou nele, e o token é um só por
// navegador), com a mensalidade bloqueada (20260720) e, na tabela que só alguns
// cargos leem, com o cargo do token fora deles. Quem toma esse vazio por "não
// existe nada" mostra a tela zerada e grava por cima do que existe.

import { supabase } from "@/lib/supabase";
import { estabelecimentoDoToken, papelDoToken } from "@/lib/tokenSessao";

/**
 * O que a pessoa faz quando a leitura falha. Um minuto é o tempo que o
 * supabase-js espera para tentar renovar a sessão outra vez depois de uma
 * renovação que falhou: antes disso, tentar não muda nada.
 */
export const COMO_LER_DE_NOVO = "Confira a conexão, espere um minuto e tente de novo. Se continuar, saia do sistema e entre outra vez.";

const semCerteza = () => ({ data: null, error: { code: "leitura_sem_certeza", message: "a leitura não prova que é deste estabelecimento" } });
const semCargo = () => ({ data: null, error: { code: "leitura_sem_cargo", message: "o cargo do token não lê esta tabela" } });

/** O token da sessão deste navegador, ou `undefined` sem sessão. */
const lerToken = async () => (await supabase.auth.getSession()).data?.session?.access_token;

/**
 * O estabelecimento da sessão deste navegador agora, para exigir o mesmo na hora
 * de gravar (`daCarga`). `null` sem sessão.
 *
 * @returns {Promise<string|null>}
 */
export const estabelecimentoDaSessao = () => lerToken().then(estabelecimentoDoToken, () => null);

/**
 * Faz a leitura com um token conferido e só aceita a resposta vazia com prova.
 *
 * O supabase-js pega o token de novo a cada pedido, e ele muda sozinho: a
 * sessão se renova (a cada pedido, com o relógio do aparelho uma hora
 * adiantado) ou outra aba entra em outro estabelecimento. Por isso a sessão é
 * lida uma vez só e o token vai preso no pedido: o vazio que volta é o que o
 * banco mostra para ELE. Token vencido vira erro do servidor.
 *
 * Linha que chega já é prova: o banco não mostra nenhuma sem sessão, então a
 * chave que faltou naquela mesma resposta não existe mesmo.
 *
 * @param {() => {setHeader: Function}} consulta - o pedido ainda não enviado
 * @param {string|null|undefined} tenantId - o estabelecimento aberto na tela
 * @param {object} [opcoes]
 * @param {string|null} [opcoes.daCarga] - sem saber qual está aberto (uma das leituras da abertura do
 *   sistema falhou), o da sessão com que a tela carregou: a leitura tem de ser do mesmo
 * @param {string[]} [opcoes.cargos] - os que o banco deixa ler esta tabela, quando não são todos
 * @param {boolean} [opcoes.vazioSemProva] - para quem dá no mesmo o vazio ser verdadeiro ou não
 *   (rodada 254): poupa a pergunta a mais ao servidor. Nunca para quem vai gravar
 * @returns {Promise<{data: object[]|null, error: any, estabelecimento?: string|null, nestaSessao?: (pedido: object) => object}>}
 *   `estabelecimento` é o do token usado, também quando a leitura falha;
 *   `nestaSessao` prende outro pedido ao mesmo token, para gravar o que foi lido
 */
export async function lerComSessaoConferida(consulta, tenantId, { daCarga, cargos, vazioSemProva } = {}) {
  let estabelecimento = null;
  try {
    const token = await lerToken();
    // Sem sessão o banco responderia à visitante, que não vê linha nenhuma:
    // perguntar só faria a pessoa esperar mais.
    if (!token) return semCerteza();
    estabelecimento = estabelecimentoDoToken(token);
    const exigido = tenantId ?? daCarga;
    if (exigido && estabelecimento !== exigido) return semCerteza();
    const nestaSessao = (pedido) => pedido.setHeader("Authorization", `Bearer ${token}`);

    const { data, error } = await nestaSessao(consulta());
    if (error) return { data: null, error, estabelecimento };
    const linhas = [data ?? []].flat();
    if (linhas.length === 0 && !vazioSemProva) {
      if (cargos && !cargos.includes(papelDoToken(token))) return { ...semCargo(), estabelecimento };
      if (!tenantId) return { ...semCerteza(), estabelecimento };
      const { data: ativa, error: erroAtiva } = await nestaSessao(supabase.rpc("assinatura_atual_ativa"));
      if (erroAtiva || ativa === false) return { ...semCerteza(), estabelecimento };
    }
    return { data: linhas, error: null, estabelecimento, nestaSessao };
  } catch (err) {
    return { data: null, error: { message: err?.message ?? "falha ao ler" }, estabelecimento };
  }
}
