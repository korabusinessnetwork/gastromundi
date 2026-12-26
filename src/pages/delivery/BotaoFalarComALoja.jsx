// ──────────────────────────────────────────────────────────────────
// BotaoFalarComALoja, o cliente chama a loja no WhatsApp (rodada 250).
//
// Aparece no cardápio online (dúvida antes de pedir) e em cada pedido de Meus
// pedidos (com o número do pedido na mensagem, para a loja saber de qual se
// trata sem perguntar). Abre a conversa com a mensagem já escrita: o cliente
// só confere e envia. Grátis, é o próprio wa.me.
//
// Sem número cadastrado na aba Entrega, não aparece: um botão que não leva a
// lugar nenhum é pior que botão nenhum.
// ──────────────────────────────────────────────────────────────────
import { LuMessageCircle } from "react-icons/lu";
import { linkFalarComALoja } from "@/features/delivery/regras/whatsapp";
import "./BotaoFalarComALoja.css";

const ROTULO = "Falar com a loja no WhatsApp";

/**
 * @param {{ whatsapp?: string|null, numeroDoPedido?: string|number|null, onde?: "cardapio"|"pedido" }} props
 *   `onde` só muda o encaixe na tela: no cardápio, abaixo do cabeçalho; no
 *   pedido, ocupando a largura do cartão.
 */
export default function BotaoFalarComALoja({ whatsapp, numeroDoPedido = null, onde = "cardapio" }) {
  const link = linkFalarComALoja(whatsapp, numeroDoPedido);
  if (!link) return null;
  const numero = String(numeroDoPedido ?? "").trim();
  return (
    <a
      className={`falar-com-a-loja falar-com-a-loja--${onde === "pedido" ? "pedido" : "cardapio"}`}
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      // Em Meus pedidos há um botão por pedido: o nome diz de qual pedido é,
      // para quem usa leitor de tela não ouvir a mesma frase repetida.
      aria-label={numero ? `${ROTULO} sobre o pedido ${numero}` : undefined}
    >
      <LuMessageCircle className="falar-com-a-loja__icone" aria-hidden="true" />
      <span>{ROTULO}</span>
    </a>
  );
}
