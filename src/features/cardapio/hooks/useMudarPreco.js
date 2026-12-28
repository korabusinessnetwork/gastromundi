import { useEffect } from "react";
import { useSessao, useCatalogo, useOffline } from "@/context/AppContext";
import { ehGerencia } from "@/constants/roles";
import { logAction } from "@/features/auditoria/dados/logger";
import { lerPrecoDoProduto, mudarPrecoDoProduto } from "@/features/cardapio/dados/produtos";
import { NADA_GRAVADO } from "@/features/cardapio/dados/gravacaoConferida";
import { noPrazo } from "@/lib/dados/mudarConfig";
import { formatarReais } from "@/lib/dinheiro";

const ACESSO_MUDOU = "Seu acesso pode ter mudado: saia do sistema e entre de novo.";

/** O que fazer quando o banco recusou com um código: a mudança não entrou, e a internet está de pé. */
function motivoDaRecusa(codigo) {
  if (/^(42501|PGRST30\d)$/.test(codigo)) return ACESSO_MUDOU;
  if (codigo.startsWith("22")) return "O sistema não aceitou este valor: confira o preço digitado e tente de novo.";
  return "O sistema não conseguiu gravar agora: espere um pouco e tente de novo.";
}

const semQuebrar = (promessa) => Promise.resolve(promessa).catch((err) => ({ data: null, error: { message: err?.message ?? "falha" } }));

/** O preço que está no banco: `null` quando o produto não aparece, `undefined` quando não deu para ler. */
async function lerPreco(id) {
  const lido = await noPrazo(semQuebrar(lerPrecoDoProduto(id)));
  if (!lido || lido.error) return undefined;
  return lido.data ? Number(lido.data.price) : null;
}

/**
 * As mudanças que ficaram sem resposta do banco, e podem ter entrado. Não moram no
 * gancho, que morre quando a janela fecha. A chave é a função do provedor de quem
 * está logado (`aindaComQuemPediu`), que nasce de novo a cada saída (rodada 235): o
 * que era da sessão de antes fica inalcançável sozinho.
 */
const semRespostaPorSessao = new WeakMap();
/** De quem é a lista de produtos deste aparelho que ainda precisa ser relida: ela pode estar cobrando o preço de antes. */
const faltaRelerPorSessao = new WeakMap();
const daSessao = (mapa, sessao) => {
  if (!mapa.has(sessao)) mapa.set(sessao, new Set());
  return mapa.get(sessao);
};

/** Outra pessoa pode ter posto o mesmo valor, que é o sugerido a todos: o registro diz só o que se sabe. */
const registroComRessalva = ({ nome, de, para }) =>
  `Preço de ${nome} está em ${formatarReais(para)}. A tela mostrava ${formatarReais(de)} quando esta mudança foi pedida, e a resposta do banco se perdeu`;

/**
 * Mudar o preço de UM produto fora do cadastro (rodada 322). Grava só o preço, e
 * só se ele ainda for o que a pessoa viu na tela.
 *
 * `podeMudar` é quem já podia pelo cadastro: gerência com a permissão Cadastro de
 * produtos. O banco confere o cargo de novo, no cadastro ativo (20270331).
 *
 * @returns {{ podeMudar: boolean, mudarPreco: (produto: {id: number, name: string, price: number}, para: number) =>
 *   Promise<{ ok: boolean, mensagem?: string, precoAgora?: number, telaEmDia?: boolean }> }}
 *   `precoAgora` é o preço que está no banco, quando ele não é mais o que a pessoa viu;
 *   `telaEmDia` falso é a lista de produtos deste aparelho que ficou com o de antes
 */
export function useMudarPreco() {
  const { currentUser, tenant } = useSessao();
  const { recarregarProdutos } = useCatalogo();
  const { aindaComQuemPediu } = useOffline();
  const podeMudar = ehGerencia(currentUser) && Boolean(currentUser?.permissions?.produtos);
  const deQuem = `${tenant?.id}|${currentUser?.id}`;
  const semResposta = daSessao(semRespostaPorSessao, aindaComQuemPediu);
  const faltaReler = daSessao(faltaRelerPorSessao, aindaComQuemPediu);
  const duvidas = () => [...semResposta].filter((d) => d.deQuem === deQuem);

  // Quem pediu pode ter saído durante a espera, e outra pessoa ter entrado nesta
  // aba: o registro e a releitura iriam com o login dela.
  const registrar = (msg) => {
    if (aindaComQuemPediu()) logAction(currentUser?.username, "produto:editar", { msg, name: currentUser?.name, role: currentUser?.role });
  };
  const relerProdutos = async () => {
    if (!aindaComQuemPediu()) return false;
    faltaReler.add(deQuem);
    const lido = await noPrazo(semQuebrar(recarregarProdutos()));
    const emDia = Boolean(lido) && !lido.error;
    // Falhou: marca outra vez, porque uma releitura de antes pode ter terminado no meio.
    if (emDia) faltaReler.delete(deQuem);
    else faltaReler.add(deQuem);
    return emDia;
  };

  /**
   * O preço que está no banco responde a estas dúvidas. Devolve se uma delas tinha
   * entrado, e a registra.
   */
  const responderDuvidas = (quais, noBanco) => {
    let entrou = false;
    for (const d of quais) {
      if (!semResposta.delete(d) || entrou || d.para !== noBanco) continue;
      entrou = true;
      registrar(registroComRessalva(d));
    }
    return entrou;
  };

  // O que ficou em dúvida é conferido ao fechar a janela e ao abrir de novo: até os
  // produtos serem relidos, este aparelho pode estar cobrando o preço de antes. A
  // releitura que falhou também volta aqui, mesmo com a dúvida já resolvida.
  const conferirDuvidas = async () => {
    const quais = podeMudar && aindaComQuemPediu() ? duvidas() : [];
    const ids = [...new Set(quais.map((d) => d.id))];
    const precos = await Promise.all(ids.map(lerPreco));
    const lidos = ids.map((id, i) => ({ id, preco: precos[i] })).filter(({ preco }) => preco != null);
    for (const { id, preco } of lidos) responderDuvidas(quais.filter((d) => d.id === id), preco);
    if (lidos.length > 0 || (podeMudar && faltaReler.has(deQuem))) await relerProdutos();
  };
  useEffect(() => {
    conferirDuvidas();
    return () => { conferirDuvidas(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao abrir e ao fechar: com a janela aberta, quem resolve é o próximo toque
  }, [deQuem]);

  const mudarPreco = async (produto, para) => {
    const de = Number(produto.price);
    const naoMudou = (motivo) => ({ ok: false, mensagem: `O preço não mudou. ${motivo}` });
    if (!podeMudar || !aindaComQuemPediu()) return naoMudou("A sessão mudou: entre de novo e tente outra vez.");

    const { error } = await semQuebrar(mudarPrecoDoProduto(produto.id, { de, para }));
    // Recusa do banco sempre tem código. Sem ele, a rede caiu ou o prazo passou, e a
    // gravação pode ter entrado.
    const emDuvida = Boolean(error) && !error.code;
    if (error && !emDuvida && error.code !== NADA_GRAVADO) return naoMudou(motivoDaRecusa(error.code));

    const noBanco = error ? await lerPreco(produto.id) : para;
    // O produto que não aparece também não prova nada: pode ser o login que venceu.
    if (noBanco == null && emDuvida) {
      semResposta.add({ deQuem, id: produto.id, nome: produto.name, de, para });
      return { ok: false, mensagem: "Não deu para confirmar se o preço mudou. Confira a internet e toque de novo." };
    }
    if (noBanco === undefined) return naoMudou("Não deu para ver o motivo: confira a internet e tente de novo.");
    if (noBanco === null) return naoMudou("O produto pode ter sido excluído, ou o seu acesso mudou. Saia do sistema e entre de novo para conferir.");

    // Se esta gravação entrou agora, o preço que estava lá era `de`.
    const tinhaEntrado = responderDuvidas(duvidas().filter((d) => d.id === produto.id), error ? noBanco : de);
    if (error && noBanco === de) return naoMudou(emDuvida ? "A internet falhou no meio do caminho: tente de novo." : ACESSO_MUDOU);
    if (noBanco === para) {
      if (!error) registrar(`Preço de ${produto.name} mudou de ${formatarReais(de)} para ${formatarReais(para)}`);
      else if (emDuvida && !tinhaEntrado) registrar(registroComRessalva({ nome: produto.name, de, para }));
      return { ok: true, precoAgora: para, telaEmDia: await relerProdutos() };
    }
    return {
      ok: false,
      mensagem: tinhaEntrado
        ? `O preço já está em ${formatarReais(noBanco)}, que você pediu antes, e o que você escolheu agora não entrou.`
        : `O preço já tinha sido trocado em outro lugar, de ${formatarReais(de)} para ${formatarReais(noBanco)}, e o que você escolheu não entrou.`,
      precoAgora: noBanco,
      telaEmDia: await relerProdutos(),
    };
  };

  return { podeMudar, mudarPreco };
}
