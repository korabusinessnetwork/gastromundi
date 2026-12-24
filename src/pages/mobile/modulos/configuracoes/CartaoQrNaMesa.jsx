import { useState } from "react";
import { useQrNaMesa } from "@/features/qrNaMesa/hooks/useQrNaMesa";

/**
 * Ligar e desligar o QR Code das mesas pelo celular (rodada 301). Escolher as
 * categorias com a prévia ao lado e imprimir são do computador, e o cartão diz isso.
 */
export default function CartaoQrNaMesa() {
  const { fase, config, ocupado, salvar } = useQrNaMesa({ completo: false });
  const [erro, setErro] = useState("");
  if (fase !== "pronto") return null;

  const semCategorias = config.categorias.length === 0;
  const alternar = async () => {
    setErro("");
    const { error } = await salvar(!config.ligado, null);
    if (error) setErro(error.message);
  };
  return (
    <>
      <div className="cfg-card">
        <div className="cfg-card__textos">
          <span className="cfg-card__titulo">QR Code na mesa</span>
          <span className="cfg-card__ajuda">
            {semCategorias
              ? "O cliente vê o cardápio, chama o garçom e pede a conta. Escolha no computador, em Configurações, Mesas, o que ele vê."
              : config.ligado
                ? "Ligado. O cliente vê o cardápio, chama o garçom e pede a conta. Imprimir é no computador."
                : "Desligado. Os QR Codes das mesas não funcionam."}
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
      {erro && <p className="mod-erro" role="alert">{erro}</p>}
    </>
  );
}
