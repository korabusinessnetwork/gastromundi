import { useRef } from "react";
import { useSessao, useCatalogo, useOffline } from "@/context/AppContext";
import { ehGerencia } from "@/constants/roles";
import { logAction } from "@/features/auditoria/dados/logger";
import { lerPrecoDoProduto, mudarPrecoDoProduto } from "@/features/cardapio/dados/produtos";
import { NADA_GRAVADO } from "@/features/cardapio/dados/gravacaoConferida";
import { noPrazo } from "@/lib/dados/mudarConfig";
import { formatarReais } from "@/lib/dinheiro";

const semQuebrar = (promessa) => Promise.resolve(promessa).catch((err) => ({ data: null, error: { message: err?.message ?? "falha" } }));

/**
 * Mudar o preço de UM produto fora do cadastro (rodada 312). Grava só o preço, e
 * só se ele ainda for o que a pessoa viu na tela.
 *
 * `podeMudar` é quem já podia pelo cadastro: gerência com a permissão Cadastro de
 * produtos. O banco confere o cargo de novo, no cadastro ativo (20270331).
 *
 * @returns {{ podeMudar: boolean, mudarPreco: (produto: {id: number, name: string, price: number}, para: number) =>
 *   Promise<{ ok: boolean, mensagem?: string, precoAgora?: number, telaEmDia?: boolean }> }}
 *   `precoAgora` é o preço que está no banco, quando se sabe; `telaEmDia` falso é a
 *   lista de produtos deste aparelho que ficou com o preço de antes
 */
export function useMudarPreco() {
  const { currentUser } = useSessao();
  const { recarregarProdutos } = useCatalogo();
  const { aindaComQuemPediu } = useOffline();
  // O que foi mandado e o banco não confirmou: pode ter entrado, e só a resposta
  // ter se perdido.
  const semResposta = useRef(new Map());
  const podeMudar = ehGerencia(currentUser) && Boolean(currentUser?.permissions?.produtos);

  const relerProdutos = async () => {
    const lido = await noPrazo(semQuebrar(recarregarProdutos()));
    return Boolean(lido) && !lido.error;
  };

  const registrar = (produto, de, para) => logAction(currentUser?.username, "produto:editar", {
    msg: `Preço de ${produto.name} mudou de ${formatarReais(de)} para ${formatarReais(para)}`,
    name: currentUser?.name, role: currentUser?.role,
  });

  const mudarPreco = async (produto, para) => {
    const de = Number(produto.price);
    const naoMudou = (motivo, resto) => ({ ok: false, mensagem: `O preço não mudou. ${motivo}`, ...resto });
    if (!podeMudar || !aindaComQuemPediu()) return naoMudou("A sessão mudou: entre de novo e tente outra vez.");

    const { error } = await semQuebrar(mudarPrecoDoProduto(produto.id, { de, para }));
    if (error && error.code !== NADA_GRAVADO) {
      semResposta.current.set(produto.id, para);
      return { ok: false, mensagem: "Não deu para confirmar se o preço mudou. Confira a internet e toque de novo." };
    }

    let foiDaqui = !error;
    if (error) {
      const lido = await noPrazo(semQuebrar(lerPrecoDoProduto(produto.id)));
      if (!lido || lido.error) return naoMudou("Não deu para ver o motivo: confira a internet e tente de novo.");
      if (!lido.data) return naoMudou("O produto pode ter sido excluído, ou o seu acesso mudou. Saia do sistema e entre de novo para conferir.");
      const noBanco = Number(lido.data.price);
      if (noBanco === de) return naoMudou("Seu acesso pode ter mudado: saia do sistema e entre de novo.");
      // A tentativa que ficou sem resposta tinha entrado.
      foiDaqui = semResposta.current.get(produto.id) === noBanco;
      if (noBanco !== para) {
        const presente = aindaComQuemPediu();
        if (presente && foiDaqui) registrar(produto, de, noBanco);
        semResposta.current.delete(produto.id);
        const oQueHouve = foiDaqui ? "A mudança que você pediu antes já tinha entrado" : "Ele já tinha sido trocado em outro lugar";
        return naoMudou(
          `${oQueHouve}, de ${formatarReais(de)} para ${formatarReais(noBanco)}. Confira e escolha de novo.`,
          { precoAgora: noBanco, telaEmDia: presente && await relerProdutos() },
        );
      }
    }

    semResposta.current.delete(produto.id);
    // Quem pediu já saiu, e outra pessoa pode ter entrado nesta aba: o registro e
    // a releitura iriam com o login dela.
    if (!aindaComQuemPediu()) return { ok: true, precoAgora: para, telaEmDia: false };
    if (foiDaqui) registrar(produto, de, para);
    return { ok: true, precoAgora: para, telaEmDia: await relerProdutos() };
  };

  return { podeMudar, mudarPreco };
}
