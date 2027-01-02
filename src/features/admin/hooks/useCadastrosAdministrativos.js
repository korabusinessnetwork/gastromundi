import { useState, useEffect, useCallback, useRef } from "react";
import { useSessao } from "@/context/AppContext";
import { CHAVES_ADMINISTRATIVO, lerCadastros, mudarCadastro, contarNotasFiscais } from "@/features/admin/dados/administrativo";
import { mudarItemNaLista } from "@/features/admin/regras/mudancaNaLista";
import { estabelecimentoDoToken } from "@/lib/tokenSessao";
import { lerTokenAuthLocal } from "@/utils/session";
import { ehGerencia } from "@/constants/roles";

const VAZIOS = Object.fromEntries(CHAVES_ADMINISTRATIVO.map((chave) => [chave, []]));

// Chave que não existe, ou com um valor que não é lista, é lista vazia na tela.
const comoListas = (lidos) => Object.fromEntries(CHAVES_ADMINISTRATIVO.map((chave) => [chave, Array.isArray(lidos[chave]) ? lidos[chave] : []]));

// Um minuto é o tempo que o supabase-js espera para tentar renovar a sessão
// outra vez depois de uma renovação que falhou: antes disso, tentar não muda nada.
export const COMO_LER_DE_NOVO = "Confira a conexão, espere um minuto e tente de novo. Se continuar, saia do sistema e entre outra vez.";
export const AVISO_DA_CARGA = "Não deu para carregar os dados do administrativo. Confira a conexão, espere um minuto e tente de novo antes de mexer nos cadastros. Se continuar, saia do sistema e entre outra vez.";
const NADA = { salvar: "Nada foi salvo", excluir: "Nada foi excluído" };

/** O que dizer quando a mudança não entrou. Cada texto diz o que fazer em seguida. */
const MENSAGENS = {
  leitura: (acao) => `${NADA[acao]}: não deu para ler a lista que já está gravada. ${COMO_LER_DE_NOVO}`,
  demora: (acao) => `${NADA[acao]}: o sistema demorou demais para responder. Confira a internet e tente de novo${acao === "salvar" ? ", o que você digitou continua aqui" : ""}.`,
  vazia: (acao) => `${NADA[acao]}: a lista gravada veio vazia, e aqui na tela havia itens. Tente de novo para ler a lista outra vez.`,
  gravacao: (acao) => (acao === "excluir"
    ? "Não deu para excluir. Nada foi apagado, tente de novo."
    : "Não deu para salvar. A alteração não foi gravada, tente de novo."),
  mudou: (acao) => (acao === "excluir"
    ? `${NADA.excluir}: este cadastro foi mudado em outro aparelho. Cancele, veja como ele ficou e exclua de novo se ainda quiser.`
    : `${NADA.salvar}: este cadastro foi mudado em outro aparelho enquanto você editava. Anote o que você mudou, cancele e abra de novo para ver como ele ficou.`),
  excluido: () => `${NADA.salvar}: este cadastro foi excluído em outro aparelho enquanto você editava. Se ainda precisar dele, toque em Cadastrar como novo.`,
};

/**
 * Os cadastros da Área Admin (fichas técnicas, fornecedores, compras e
 * impostos): a carga, a falha dela e a mudança de um item por vez (rodada 236).
 *
 * São só da gerência, aqui e no banco, e a contagem das notas de entrada também
 * (rodada 346). O Caixa com Relatórios abre a Gestão para as Notas Emitidas e os
 * Manuais: para ele nada é pedido, e não há o que esperar nem o que avisar.
 */
export function useCadastrosAdministrativos() {
  const { tenant, loading: sistemaAbrindo, currentUser } = useSessao();
  const gerencia = ehGerencia(currentUser);
  const tenantId = tenant?.id;
  // Ao recarregar a página, a tela aparece antes de o estabelecimento chegar.
  // Ler sem ele daria falha em quem ainda não tem cadastro nenhum.
  const esperandoEstabelecimento = sistemaAbrindo && !tenantId;
  const [cadastros, setCadastros] = useState(VAZIOS);
  const [notasFiscaisCount, setNotasFiscaisCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [tentando, setTentando] = useState(false);
  // Rodada 1.4 da revisão (T-04) e 236: sem certeza da leitura, as listas da
  // tela não valem, e nada é gravado até ler de novo.
  const [leituraFalhou, setLeituraFalhou] = useState(false);
  // O que esta tela mandou gravar e o banco não confirmou, por item. A gravação
  // pode ter chegado e só a resposta se perdido.
  const tentativas = useRef(new Map());
  // O estabelecimento da sessão com que esta tela carregou. Quando o sistema
  // abre sem saber qual é (uma das leituras da abertura falhou), é ele que se
  // exige daí em diante: o token muda se outra aba entrar em outro.
  const daCarga = useRef(null);

  const trocarLista = useCallback((chave, lista) => setCadastros((atuais) => ({ ...atuais, [chave]: lista })), []);

  const carregar = useCallback(async () => {
    const { data, error, estabelecimento } = await lerCadastros(CHAVES_ADMINISTRATIVO, tenantId, daCarga.current);
    // Sem sessão (sem internet e com ela vencida), vale o do token que ficou
    // guardado: sem nenhum, o Salvar recusaria mesmo depois de a sessão voltar.
    daCarga.current ??= estabelecimento ?? estabelecimentoDoToken(lerTokenAuthLocal());
    setLeituraFalhou(Boolean(error));
    if (!error) setCadastros(comoListas(data));
  }, [tenantId]);

  const abrir = useCallback(async () => {
    const [, { count }] = await Promise.all([carregar(), contarNotasFiscais()]);
    setNotasFiscaisCount(count || 0);
    setLoading(false);
  }, [carregar]);
  useEffect(() => { if (gerencia && !esperandoEstabelecimento) abrir(); }, [abrir, gerencia, esperandoEstabelecimento]);

  // Sem `loading`: ele desmontaria a aba aberta, e a nota que a pessoa está
  // digitando iria embora junto.
  const tentarDeNovo = async () => {
    setTentando(true);
    await abrir();
    setTentando(false);
  };

  /**
   * Inclui (`antes` nulo), edita ou exclui (`depois` nulo) UM item, sobre a
   * lista que está no banco agora. `antes` é o item como a tela o mostrava
   * quando a pessoa abriu a janela. `reconhecer` é o de `mudarItemNaLista`.
   *
   * @returns {Promise<{error: object|null, mensagem?: string, motivo?: string, existente?: object}>}
   *   a mensagem é para quem chamou mostrar dentro da própria janela: no topo da
   *   página ela ficava atrás do fundo escuro (varredura de 2026-12-16, item 6).
   *   `motivo` é a chave dela em MENSAGENS
   */
  const mudar = async (chave, { antes, depois, reconhecer }) => {
    const acao = depois ? "salvar" : "excluir";
    const recusar = (motivo, error) => ({ error: error ?? { message: motivo }, mensagem: MENSAGENS[motivo](acao), motivo });

    const item = `${chave}:${(depois ?? antes).id}`;
    const { data, error, etapa, lidos } = await mudarCadastro(chave, {
      tenantId,
      daCarga: daCarga.current,
      // Com a leitura falhando, as listas da tela não dizem o que há no banco.
      tinhaItens: !leituraFalhou && cadastros[chave].length > 0,
      mudar: (lista) => mudarItemNaLista(chave, lista, { antes, depois, reconhecer, tentativas: tentativas.current.get(item) }),
    });
    // A releitura trouxe as quatro listas que a carga não tinha conseguido.
    if (lidos && leituraFalhou) {
      setCadastros(comoListas(lidos));
      setLeituraFalhou(false);
    }
    if (error) {
      if (etapa === "gravacao" && depois) tentativas.current.set(item, [...(tentativas.current.get(item) ?? []), depois]);
      // As listas da tela deixaram de valer: a próxima tentativa parte do banco.
      if (etapa === "vazia") setLeituraFalhou(true);
      return recusar(etapa, error);
    }
    trocarLista(chave, data.lista);
    if (data.conflito) return recusar(data.conflito);
    tentativas.current.delete(item);
    return { error: null, existente: data.existente };
  };

  return {
    cadastros: gerencia ? cadastros : VAZIOS,
    loading: gerencia && loading,
    leituraFalhou: gerencia && leituraFalhou,
    notasFiscaisCount, tentando, tentarDeNovo, mudar, trocarLista,
  };
}
