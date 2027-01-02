import { useEffect, useRef, useState } from "react";
import { LuReceipt, LuCircleCheck, LuCircleAlert, LuQrCode } from "react-icons/lu";
import { useSessao } from "@/context/AppContext";
import { montarCupomPreNota, buscarConfigImpressao } from "@/features/impressao/dados/impressao";
import { imprimirDocumento } from "@/features/impressao/regras/drivers";
import { koraPrinterPronto } from "@/features/ponte/dados/ponte";
import { comecarPrazoDaChave } from "@/features/caixa/dados/chavePix";
import { usePixNaConta } from "@/features/pdv/pix/usePixNaConta";
import { avisoDaContaSemQrCode } from "@/features/pdv/pix/qrCodeNaConta";
import "./ImpressaoAcoes.css";
import { mensagemDeFalha } from "@/features/pdv/regras/mensagemDeFalha";

/**
 * Ação de impressão do checkout (F015): "Imprimir conta", a conta que o
 * cliente pede antes de pagar (cupom não fiscal, base do add-on fiscal,
 * F019). O comprovante de pagamento saiu daqui: antes de pagar não há o que
 * comprovar, e ele fica na tela de venda concluída. Carregando, erro e
 * sucesso aparecem ao lado do botão, sem travar o checkout.
 *
 * `montarVenda()` é fornecido pelo `CheckoutView` — ele já sabe montar
 * o formato de venda a partir do estado local do carrinho/pagamento;
 * este componente só cuida de buscar a config de impressão, montar o
 * template certo e abrir a janela de impressão.
 *
 * Com a chave "QR Code do Pix na conta" ligada (rodada 323), a conta sai com o
 * código do valor dela. Quando não dá, ela sai do mesmo jeito, sem ele, e o
 * motivo fica escrito embaixo do botão até a próxima impressão.
 *
 * `semConta`: um item da comanda não dá para somar, e a tela diz qual (rodada 342, ajuste 3). Não há conta para
 * levar ao cliente, nem sozinha ao abrir o fechamento.
 */
export default function ImpressaoAcoes({ montarVenda, semConta = false }) {
  const { tenant } = useSessao();
  const [status, setStatus] = useState(null); // null | "imprimindo" | "erro" | "sucesso"
  const [mensagemErro, setMensagemErro] = useState("");
  const [avisoPix, setAvisoPix] = useState(null);
  const contaAutomaticaRef = useRef(false);
  const prepararConta = usePixNaConta();
  // A conta que está na tela agora: entre o toque e o papel há leituras do banco.
  const montarVendaRef = useRef(montarVenda);
  useEffect(() => { montarVendaRef.current = montarVenda; });

  // O navegador só deixa abrir a janela de impressão por poucos segundos depois
  // do toque (5 no Chrome): passou disso, não sai papel nenhum. Por isso a chave
  // Pix é pedida no toque e chega enquanto se espera o que a conta sempre esperou:
  // com a opção ligada, o papel sai na mesma hora ou, no máximo, em 2 segundos.
  const imprimir = async (automatica) => {
    if (status === "imprimindo") return;
    setStatus("imprimindo");
    setAvisoPix(null);
    try {
      const leitura = automatica ? { data: automatica.config } : buscarConfigImpressao();
      const terminarConta = prepararConta(() => montarVendaRef.current(), automatica?.prazo);
      const { data: configImpressao } = await leitura;
      // Uma pergunta só por papel: a resposta guardada pode vencer enquanto se espera a
      // chave, e perguntar de novo passaria do tempo em que o navegador deixa imprimir.
      const koraPronto = await koraPrinterPronto();
      const { venda, pix, motivo } = await terminarConta(configImpressao?.pixNaConta === true);
      const dados = montarCupomPreNota({ venda, tenant, configImpressao, pix });
      const { error, qrCode } = await imprimirDocumento(dados, configImpressao?.perfilImpressora, { koraPronto });
      if (error) {
        setMensagemErro(mensagemDeFalha(error, "Não foi possível imprimir agora. Confira se a impressora está ligada."));
        setStatus("erro");
        return;
      }
      setStatus("sucesso");
      setAvisoPix(avisoDaContaSemQrCode(motivo ?? qrCode));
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
    // O toque foi o que abriu o fechamento: o prazo da chave conta daqui, mas ela
    // só é lida se a conta vai mesmo sair.
    const prazo = comecarPrazoDaChave();
    (async () => {
      const { data: configImpressao } = await buscarConfigImpressao();
      // Se o operador voltou do fechamento antes da config chegar, não sai
      // papel de uma conta que ele desistiu de fechar.
      if (!vivo || semConta || !configImpressao?.imprimirContaNoCheckout) return;
      imprimir({ config: configImpressao, prazo });
    })();
    return () => { vivo = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`impressao-acoes${avisoPix ? " impressao-acoes--com-aviso" : ""}`}>
      <button
        type="button"
        className="impressao-acoes__botao"
        onClick={() => imprimir()}
        disabled={semConta || status === "imprimindo"}
      >
        <LuReceipt size={16} /> {status === "imprimindo" ? "Imprimindo…" : "Imprimir conta"}
      </button>
      {status === "erro" && (
        <span className="impressao-acoes__status impressao-acoes__status--erro">
          <LuCircleAlert size={13} /> {mensagemErro}
        </span>
      )}
      {status === "sucesso" && !avisoPix && (
        <span className="impressao-acoes__status impressao-acoes__status--sucesso">
          <LuCircleCheck size={13} /> Enviado para impressão
        </span>
      )}
      {avisoPix && (
        <p className="impressao-acoes__aviso-pix" role="status">
          <LuQrCode size={16} aria-hidden="true" /> <span>{avisoPix}</span>
        </p>
      )}
    </div>
  );
}
