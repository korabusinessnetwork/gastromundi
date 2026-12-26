import { useState } from "react";
import { useCaixa, useConfig } from "@/context/AppContext";
import { nuncaFoiAberto } from "@/features/configuracoes/regras/primeirosPassos";
import { useQrNaMesa } from "@/features/qrNaMesa/hooks/useQrNaMesa";

const ESCOLHER = "O cliente vê o cardápio, chama o garçom e pede a conta. Escolha no computador, em Configurações, Mesas, o que ele vê.";
const LIGADO = "Ligado. O cliente vê o cardápio, chama o garçom e pede a conta. Imprimir é no computador.";
const DESLIGADO = "Desligado. Os QR Codes das mesas não funcionam.";
// O botão que abre fica na tela do computador: a Frente de Caixa do celular não o oferece a quem já vende.
const SEM_CAIXA =
  "Ligado. O caixa ainda não foi aberto, e por isso o cliente vê o cardápio mas não consegue chamar. Abra no computador, em Configurações, Mesas, QR Code na mesa.";

const PEDINDO = "Ligado. O cliente manda o pedido pela mesa, e alguém da equipe confere e lança. Nada vai sozinho para a cozinha.";
const SEM_PEDIR = "Desligado. Ligue para o cliente mandar o pedido pela mesa. Alguém da equipe confere antes de ir para a cozinha.";

/**
 * Ligar e desligar o QR Code das mesas pelo celular (rodada 301), e o pedido do cliente
 * por ele (rodada 320). Escolher as
 * categorias com a prévia ao lado e imprimir são do computador, e o cartão diz isso.
 */
export default function CartaoQrNaMesa() {
  const { fase, config, pedidos, ocupado, salvar, salvarPedidos } = useQrNaMesa({ completo: false });
  const { caixaNuncaAberto } = useConfig();
  const { sessaoAbertaEm } = useCaixa();
  const [erro, setErro] = useState("");
  if (fase !== "pronto") return null;

  const semCategorias = config.categorias.length === 0;
  const ligado = nuncaFoiAberto({ caixaNuncaAberto, sessaoAbertaEm }) ? SEM_CAIXA : LIGADO;
  const mudar = async (gravar) => {
    setErro("");
    const { error } = await gravar();
    if (error) setErro(error.message);
  };
  const alternar = () => mudar(() => salvar(!config.ligado, null));
  return (
    <>
      <div className="cfg-card">
        <div className="cfg-card__textos">
          <span className="cfg-card__titulo">QR Code na mesa</span>
          <span className="cfg-card__ajuda">
            {semCategorias ? ESCOLHER : config.ligado ? ligado : DESLIGADO}
          </span>
        </div>
        <button
          type="button"
          className={`cfg-toggle${config.ligado ? " cfg-toggle--on" : ""}`}
          aria-pressed={config.ligado}
          aria-label="QR Code na mesa"
          onClick={alternar}
          disabled={ocupado || (semCategorias && !config.ligado)}
        >
          <span className="cfg-toggle__bolinha" />
        </button>
      </div>
      {config.ligado && pedidos !== null && (
        <div className="cfg-card">
          <div className="cfg-card__textos">
            <span className="cfg-card__titulo">Deixar o cliente pedir pelo celular</span>
            <span className="cfg-card__ajuda">{pedidos ? PEDINDO : SEM_PEDIR}</span>
          </div>
          <button
            type="button"
            className={`cfg-toggle${pedidos ? " cfg-toggle--on" : ""}`}
            aria-pressed={pedidos}
            aria-label="Deixar o cliente pedir pelo celular"
            onClick={() => mudar(() => salvarPedidos(!pedidos))}
            disabled={ocupado}
          >
            <span className="cfg-toggle__bolinha" />
          </button>
        </div>
      )}
      {erro && <p className="mod-erro" role="alert">{erro}</p>}
    </>
  );
}
