import { useState, useEffect, useCallback, useRef } from "react";
import { useSessao } from "@/context/AppContext";
import { CHAVES_ADMINISTRATIVO, lerCadastros, mudarCadastro, contarNotasFiscais } from "@/features/admin/dados/administrativo";
import { mudarItemNaLista } from "@/features/admin/regras/mudancaNaLista";

const VAZIOS = Object.fromEntries(CHAVES_ADMINISTRATIVO.map((chave) => [chave, []]));

// Um minuto é o tempo que o supabase-js espera para tentar renovar a sessão
// outra vez depois de uma renovação que falhou: antes disso, tentar não muda nada.
export const AVISO_DA_CARGA = "Não deu para carregar os dados do administrativo. Confira a conexão, espere um minuto e tente de novo antes de mexer nos cadastros. Se continuar, saia do sistema e entre outra vez.";
const NADA = { salvar: "Nada foi salvo", excluir: "Nada foi excluído" };

/** O que dizer quando a mudança não entrou. Cada texto diz o que fazer em seguida. */
const MENSAGENS = {
  leitura: (acao) => `${NADA[acao]}: não deu para ler a lista que já está gravada. Confira a conexão, espere um minuto e tente de novo. Se continuar, saia do sistema e entre outra vez.`,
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
 */
export function useCadastrosAdministrativos() {
  const { tenant } = useSessao();
  const tenantId = tenant?.id;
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

  const trocarLista = useCallback((chave, lista) => setCadastros((atuais) => ({ ...atuais, [chave]: lista })), []);

  /** Lê os quatro cadastros. Devolve as listas, ou `null` se não há certeza. */
  const carregar = useCallback(async () => {
    const { data, error } = await lerCadastros(CHAVES_ADMINISTRATIVO, tenantId);
    setLeituraFalhou(Boolean(error));
    if (error) return null;
    const listas = Object.fromEntries(CHAVES_ADMINISTRATIVO.map((chave) => [chave, Array.isArray(data[chave]) ? data[chave] : []]));
    setCadastros(listas);
    return listas;
  }, [tenantId]);

  const abrir = useCallback(async () => {
    const [, { count }] = await Promise.all([carregar(), contarNotasFiscais()]);
    setNotasFiscaisCount(count || 0);
    setLoading(false);
  }, [carregar]);
  useEffect(() => { abrir(); }, [abrir]);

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
   * quando a pessoa abriu a janela. `jaExiste` é o de `mudarItemNaLista`.
   *
   * @returns {Promise<{error: object|null, mensagem?: string, motivo?: string, existente?: object}>}
   *   a mensagem é para quem chamou mostrar dentro da própria janela: no topo da
   *   página ela ficava atrás do fundo escuro (varredura de 2026-12-16, item 6).
   *   `motivo` é a chave dela em MENSAGENS
   */
  const mudar = async (chave, { antes, depois, jaExiste }) => {
    const acao = depois ? "salvar" : "excluir";
    const recusar = (motivo, error) => ({ error: error ?? { message: motivo }, mensagem: MENSAGENS[motivo](acao), motivo });

    const daTela = leituraFalhou ? await carregar() : cadastros;
    if (!daTela) return recusar("leitura");

    const item = `${chave}:${(depois ?? antes).id}`;
    const { data, error, etapa } = await mudarCadastro(chave, {
      tenantId,
      tinhaItens: daTela[chave].length > 0,
      mudar: (lista) => mudarItemNaLista(chave, lista, { antes, depois, jaExiste, tentativas: tentativas.current.get(item) }),
    });
    if (error) {
      if (etapa === "gravacao" && depois) tentativas.current.set(item, [...(tentativas.current.get(item) ?? []), depois]);
      // As listas da tela deixaram de valer: a próxima tentativa lê tudo antes.
      if (etapa === "vazia") setLeituraFalhou(true);
      return recusar(etapa, error);
    }
    trocarLista(chave, data.lista);
    if (data.conflito) return recusar(data.conflito);
    tentativas.current.delete(item);
    return { error: null, existente: data.existente };
  };

  return { cadastros, notasFiscaisCount, loading, leituraFalhou, tentando, tentarDeNovo, mudar, trocarLista };
}
