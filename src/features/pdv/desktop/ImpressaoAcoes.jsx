import { useEffect, useRef, useState } from "react";
import { LuPrinter, LuReceipt, LuCircleCheck, LuCircleAlert } from "react-icons/lu";
import { useSessao } from "@/context/AppContext";
import { montarComprovantePagamento, montarCupomPreNota, buscarConfigImpressao } from "@/features/impressao/dados/impressao";
import { imprimirDocumento } from "@/features/impressao/regras/drivers";
import "./ImpressaoAcoes.css";
import { mensagemDeFalha } from "@/features/pdv/regras/mensagemDeFalha";

/**
 * Ações de impressão do checkout — F015. Dois templates lado a lado,
 * sempre visíveis (nada escondido em menu — princípio nº 1):
 * "Comprovante" (recibo de pagamento) e "Pré-nota" (cupom não fiscal,
 * base para o futuro add-on fiscal, F019). Estados de carregando/erro/
 * sucesso ficam visíveis ao lado dos botões, sem travar o checkout.
 *
 * `montarVenda()` é fornecido pelo `CheckoutView` — ele já sabe montar
 * o formato de venda a partir do estado local do carrinho/pagamento;
 * este componente só cuida de buscar a config de impressão, montar o
 * template certo e abrir a janela de impressão.
 */
export default function ImpressaoAcoes({ montarVenda }) {
  const { tenant } = useSessao();
  const [status, setStatus] = useState(null); // null | "imprimindo" | "erro" | "sucesso"
  const [mensagemErro, setMensagemErro] = useState("");
  const contaAutomaticaRef = useRef(false);

  const imprimir = async (tipo) => {
    if (status === "imprimindo") return;
    setStatus("imprimindo");
    try {
      const { data: configImpressao } = await buscarConfigImpressao();
      const venda = montarVenda();
      const dados = tipo === "cupom"
        ? montarCupomPreNota({ venda, tenant, configImpressao })
        : montarComprovantePagamento({ venda, tenant, configImpressao });
      const { error } = await imprimirDocumento(dados, configImpressao?.perfilImpressora);
      if (error) {
        setMensagemErro(mensagemDeFalha(error, "Não foi possível imprimir agora. Confira se a impressora está ligada."));
        setStatus("erro");
        return;
      }
      setStatus("sucesso");
      setTimeout(() => setStatus((s) => (s === "sucesso" ? null : s)), 2500);
    } catch (err) {
      setMensagemErro(mensagemDeFalha(err, "Não foi possível imprimir agora. Confira se a impressora está ligada."));
      setStatus("erro");
    }
  };

  // Conta do cliente sozinha ao abrir o fechamento (opcional — decisão do
  // dono 2026-07-29). Este componente só existe enquanto o checkout está
  // aberto, então "montou" é exatamente "abriu o fechamento". A trava é ref
  // e não estado para o StrictMode não render dois papéis em desenvolvimento.
  useEffect(() => {
    if (contaAutomaticaRef.current) return;
    contaAutomaticaRef.current = true;
    let vivo = true;
    (async () => {
      const { data: configImpressao } = await buscarConfigImpressao();
      // Se o operador voltou do fechamento antes da config chegar, não sai
      // papel de uma conta que ele desistiu de fechar.
      if (!vivo || !configImpressao?.imprimirContaNoCheckout) return;
      imprimir("cupom");
    })();
    return () => { vivo = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="impressao-acoes">
      <button
        type="button"
        className="impressao-acoes__botao"
        onClick={() => imprimir("comprovante")}
        disabled={status === "imprimindo"}
      >
        <LuPrinter size={16} /> {status === "imprimindo" ? "Imprimindo…" : "Comprovante"}
      </button>
      <button
        type="button"
        className="impressao-acoes__botao"
        onClick={() => imprimir("cupom")}
        disabled={status === "imprimindo"}
      >
        <LuReceipt size={16} /> Pré-nota
      </button>
      {status === "erro" && (
        <span className="impressao-acoes__status impressao-acoes__status--erro">
          <LuCircleAlert size={13} /> {mensagemErro}
        </span>
      )}
      {status === "sucesso" && (
        <span className="impressao-acoes__status impressao-acoes__status--sucesso">
          <LuCircleCheck size={13} /> Enviado para impressão
        </span>
      )}
    </div>
  );
}
