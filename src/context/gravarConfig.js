import { gravarChaveConfig } from "@/features/configuracoes/dados/config";
import { reportarFalha } from "@/lib/observabilidade";
import { sessaoMudou } from "./sessaoMudou";

/**
 * Grava uma chave de `config` e, se o banco recusar, chama `desfazer` para a
 * tela voltar ao valor anterior (o ajuste é otimista). Usado pela fatia da
 * configuração e pelos ajustes do caixa (fundo e abertura), que também moram
 * em `config` (tarefa 2.9 do plano de refatoração).
 *
 * `reportar` é o registro de falha de quem chama, quando ele sabe de quem é o
 * trabalho que espera (`useRegistrosDaqui`). `continuar` diz se quem pediu ainda
 * é quem está logado (`aindaComQuemPediu`): o ajuste que vem depois de outra
 * gravação trocaria o de outro estabelecimento.
 */
export async function gravarConfig(chave, valor, desfazer, { reportar = reportarFalha, continuar = () => true } = {}) {
  if (!continuar()) {
    desfazer();
    return { error: sessaoMudou("O ajuste não foi salvo") };
  }
  const { error } = await gravarChaveConfig(chave, valor);
  if (error) {
    console.error(`config upsert (${chave}) error:`, error);
    reportar(error, { acao: "gravarConfig", tabela: "config", key: chave });
    desfazer();
    return { error };
  }
  return { error: null };
}
