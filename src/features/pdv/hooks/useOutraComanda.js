import { useRef, useState } from "react";
import { buscarComandaAbertaPorNumero } from "@/features/comandas/dados/comandas";
import { nomeTrava } from "@/features/comandas/regras/comandaLock";
import { rotuloNaFrase } from "@/features/comandas/regras/rotuloComanda";

const FALTA_O_NUMERO = "Digite o número ou o nome da comanda.";
const mesmoNumero = (a, b) => String(a ?? "").trim() === String(b ?? "").trim();
const emUso = (comanda, quem) => `A ${rotuloNaFrase(comanda)} está em uso por ${quem}. Espere liberar ou escolha outra.`;

/**
 * "Lançar em outra comanda" (rodada 348, ajuste 3 da revisão): a comanda da tela já é de outro cliente, e o pedido vai para
 * a certa sem ninguém redigitar. A pessoa diz o número, e a tela passa para ela com o carrinho inteiro (itens, observações
 * e escolhas). Nada é gravado aqui: quem grava é o Lançar pedido, com a pessoa vendo o que a comanda já tem.
 *
 * O número segue as regras de sempre: a do delivery não aparece, a em uso por outra pessoa espera, e a vazia pede a mesa
 * onde ela é obrigatória. O banco é perguntado antes, porque o tempo real pode estar fora do ar, que é como se chega aqui.
 *
 * @param {object} tela o que o `usePdv` tem. `entrarNela(comanda, { pedirMesa })`: põe a comanda na tela, com o carrinho
 */
export function useOutraComanda({
  selected, abertas, ocupada, pedeMesa, emUsoPorOutro, adquirirTrava, liberarTrava, conferirSeFechou, porNaLista, aindaComQuemPediu, comandaSoDaTela, entrarNela,
}) {
  // null: a janela fechada. `{ numero, erro, conferindo }`
  const [outra, setOutra] = useState(null);
  const agora = useRef(null);
  agora.current = { aberta: outra !== null, daTela: selected?.id };
  const conferindo = useRef(false);

  const pedirOutraComanda = () => setOutra({ numero: "", erro: "", conferindo: false });
  const desistirDaOutra = () => setOutra(null);
  const escreverOutra = (numero) => setOutra((atual) => ({ ...atual, numero, erro: "" }));
  const parar = (erro) => { setOutra((atual) => atual && { ...atual, erro, conferindo: false }); };

  /** A que está aberta com o número: a da lista, ou a que só o banco sabe. Sem resposta dele, a nova segue como sempre. */
  const procurar = async (numero) => {
    const daLista = abertas.find((o) => mesmoNumero(o.comanda, numero));
    if (daLista) return daLista;
    try {
      const { data } = await buscarComandaAbertaPorNumero(numero);
      if (data && aindaComQuemPediu()) { porNaLista(data); return data; }
    } catch { /* sem resposta: segue como nova */ }
    return null;
  };

  /** @returns {Promise<{ comanda?: object|null, erro?: string }>} em qual entrar; null é uma nova */
  const escolher = async (numero) => {
    const achada = await procurar(numero);
    if (!achada) return { comanda: null };
    if (emUsoPorOutro(achada)) return { erro: emUso(achada.comanda, nomeTrava(achada)) };
    // A trava agora, e não depois: perdida com o pedido já na outra comanda, ele sairia da tela com ela.
    const trava = await adquirirTrava(achada.id);
    if (trava.ok) return { comanda: achada };
    // A lista pode mostrar uma que já fechou.
    if (!trava.sumiu) return { erro: emUso(achada.comanda, trava.nome) };
    const { fechou, aberta } = await conferirSeFechou(achada);
    if (!fechou) return { comanda: achada };
    // Ela fechou, e o número já é de uma terceira: a pessoa lê de quem é antes.
    return aberta ? { erro: `A ${rotuloNaFrase(numero)} acabou de mudar: ${aberta.quem}. Se é a do pedido, toque de novo.` } : { comanda: null };
  };

  const confirmarOutra = async () => {
    const numero = outra?.numero.trim();
    if (outra === null || conferindo.current || ocupada) return;
    if (!numero) { parar(FALTA_O_NUMERO); return; }
    if (mesmoNumero(selected?.comanda, numero)) { parar(`A ${rotuloNaFrase(numero)} é a que já está na tela. Digite outra.`); return; }
    const deOnde = selected.id;
    conferindo.current = true;
    setOutra((atual) => ({ ...atual, erro: "", conferindo: true }));
    try {
      const { comanda, erro } = await escolher(numero);
      const { mesa, apelido } = selected;
      const pedirMesa = pedeMesa && !(comanda ?? { mesa }).mesa && !(comanda?.items?.length > 0);
      // A pessoa fechou a janela, ou a tela mudou de comanda enquanto o banco respondia.
      const desistiu = !agora.current.aberta || agora.current.daTela !== deOnde;
      // Quem segura a comanda é a tela dela: enquanto não se entra, ela fica livre para os outros.
      if (comanda && (desistiu || pedirMesa)) liberarTrava(comanda.id);
      if (desistiu) return;
      if (erro) { parar(erro); return; }
      setOutra(null);
      // Numa comanda nova vão a mesa e o nome de quem pediu: o número é que era o errado.
      entrarNela(comanda ?? comandaSoDaTela(numero, { mesa, apelido }), { pedirMesa, mesa, apelido });
    } catch {
      parar("Não deu para conferir a comanda agora. Tente de novo.");
    } finally {
      conferindo.current = false;
    }
  };

  return { outra, pedirOutraComanda, desistirDaOutra, escreverOutra, confirmarOutra };
}
