import { useEffect, useMemo, useRef, useState } from "react";
import { useSessao } from "@/context/AppContext";
import { montarCupomPreNota } from "@/features/impressao/dados/impressao";
import { QR_CODE_DE_EXEMPLO, VENDA_EXEMPLO } from "@/features/impressao/regras/contaDeExemplo";
import { comQrCodeDesenhado, gerarHtmlComPerfil } from "@/features/impressao/regras/drivers/browserRaster";
import { larguraEmPx } from "@/features/impressao/regras/largura";

/**
 * O papel da conta com o QR Code do Pix, pelo mesmo caminho da impressão de
 * verdade e com uma venda de mentira (rodada 323).
 *
 * @param {{ config: object, nome: string }} p a configuração de impressão gravada e quem recebe o Pix
 */
export default function PreviaDaConta({ config, nome }) {
  const { tenant } = useSessao();
  const papel = useRef(null);
  const [altura, setAltura] = useState(null); // a do papel, medida depois de montado
  const documento = useMemo(() => montarCupomPreNota({
    venda: VENDA_EXEMPLO, tenant, configImpressao: config, pix: { codigo: QR_CODE_DE_EXEMPLO, valor: VENDA_EXEMPLO.total, nome },
  }), [tenant, config, nome]);
  const [desenhado, setDesenhado] = useState(null);
  useEffect(() => {
    let vale = true;
    comQrCodeDesenhado(documento).then((d) => { if (vale) setDesenhado(d); });
    return () => { vale = false; };
  }, [documento]);

  // O papel nasce embaixo do botão, e quase sempre fora da tela.
  useEffect(() => {
    if (altura) papel.current?.scrollIntoView?.({ block: "nearest" });
  }, [altura]);

  return (
    <div className="qr-na-conta__previa">
      {desenhado && (
        <iframe
          ref={papel}
          title="Exemplo da conta com o QR Code do Pix"
          srcDoc={gerarHtmlComPerfil(desenhado, config?.perfilImpressora)}
          className="qr-na-conta__papel"
          style={{ "--papel-largura": `${larguraEmPx(config?.perfilImpressora?.larguraMm)}px`, "--papel-altura": `${altura ?? 520}px` }}
          onLoad={(e) => setAltura(e.currentTarget.contentDocument?.documentElement?.scrollHeight || null)}
        />
      )}
      <p className="chave-pix__dica">
        Exemplo com uma venda de mentira, e o QR Code daqui não cobra nada. Na impressora térmica a letra é a dela, e o QR
        Code sai no mesmo lugar.
      </p>
    </div>
  );
}
