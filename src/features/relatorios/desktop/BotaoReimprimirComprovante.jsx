import { useState } from "react";
import { LuPrinter, LuCircleCheck, LuCircleAlert } from "react-icons/lu";
import { useSessao } from "@/context/AppContext";
import { montarComprovantePagamento, buscarConfigImpressao } from "@/features/impressao/dados/impressao";
import { imprimirDocumento } from "@/features/impressao/regras/drivers";
import { itensDoPapel } from "@/features/comandas/regras/itensDaConta";
import { origemDaVenda } from "@/features/relatorios/regras/relatorioDelivery";
import "./BotaoReimprimirComprovante.css";

/**
 * A venda gravada, como o checkout a entrega ao comprovante da hora (rodada 345):
 *
 * - os itens juntos pela mesma `itensDoPapel`. A venda do delivery fica linha por linha: ela não guarda o
 *   complemento sem produto ligado nem a observação do pedido, e duas linhas que parecem iguais podem ser
 *   pedidos diferentes. E o delivery não tem comprovante da hora para igualar;
 * - o desconto com o nome dele. O banco guarda só o valor, e sem o tipo o papel dizia "Acréscimo -R$ 5,00".
 */
const comoNaHora = (venda) => ({
  ...venda,
  items: origemDaVenda(venda) === "delivery" ? venda.items : itensDoPapel(venda.items),
  ajuste: venda.ajuste ?? (venda.valorAjuste < 0 ? { tipo: "desconto" } : null),
});

/** A data da venda, que o papel leva no lugar da de agora. Sem data que se leia, nada, e vale a de agora. */
const quandoFoi = ({ at }) => (Number.isNaN(Date.parse(at)) ? {} : { agora: new Date(at) });

/**
 * Reimpressão manual do comprovante de pagamento de uma venda já
 * finalizada, a partir do histórico de vendas (Relatório).
 *
 * O papel pode se perder, molhar ou nem sair na hora (impressora offline).
 * Sem depender de refazer a venda, o operador reimprime o comprovante
 * daquela comanda como ele saiu na hora: a mesma montadora do fechamento
 * (`montarComprovantePagamento`), com a venda como o checkout a entrega e a
 * data dela. O que a venda relida do banco não traz não volta ao papel: a
 * observação do item e o troco (specs/comprovante-reimpresso-igual.md).
 *
 * Fire-and-forget: buscarConfigImpressao nunca lança (cai no cache/local
 * offline) e imprimirDocumento devolve { error } sem lançar. O status
 * (imprimindo/erro/sucesso) fica visível ao lado do botão sem travar a tela.
 */
export default function BotaoReimprimirComprovante({ venda, compacto = false }) {
  const { tenant } = useSessao();
  const [status, setStatus] = useState(null); // null | "imprimindo" | "erro" | "sucesso"
  const [mensagemErro, setMensagemErro] = useState("");

  const reimprimir = async () => {
    if (status === "imprimindo" || !venda) return;
    setStatus("imprimindo");
    setMensagemErro("");
    try {
      const { data: configImpressao } = await buscarConfigImpressao();
      const documento = {
        ...montarComprovantePagamento({ venda: comoNaHora(venda), tenant, configImpressao }),
        ...quandoFoi(venda),
      };
      const { error } = await imprimirDocumento(documento, configImpressao?.perfilImpressora);
      if (error) {
        setMensagemErro(error.message ?? "Não foi possível imprimir agora.");
        setStatus("erro");
        return;
      }
      setStatus("sucesso");
      setTimeout(() => setStatus((s) => (s === "sucesso" ? null : s)), 2500);
    } catch (err) {
      setMensagemErro(err?.message ?? "Não foi possível imprimir agora.");
      setStatus("erro");
    }
  };

  return (
    <span className="reimprimir-comprovante">
      <button
        type="button"
        className={`reimprimir-comprovante__botao${compacto ? " reimprimir-comprovante__botao--compacto" : ""}`}
        onClick={reimprimir}
        disabled={status === "imprimindo"}
        title="Reimprimir comprovante de pagamento"
      >
        <LuPrinter size={compacto ? 15 : 16} />
        {!compacto && (
          <span>{status === "imprimindo" ? "Imprimindo…" : "Reimprimir comprovante"}</span>
        )}
      </button>
      {status === "erro" && (
        <span className="reimprimir-comprovante__status reimprimir-comprovante__status--erro">
          <LuCircleAlert size={13} /> {mensagemErro}
        </span>
      )}
      {status === "sucesso" && (
        <span className="reimprimir-comprovante__status reimprimir-comprovante__status--sucesso">
          <LuCircleCheck size={13} /> Enviado para impressão
        </span>
      )}
    </span>
  );
}
