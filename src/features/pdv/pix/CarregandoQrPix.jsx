import { LuLoaderCircle } from "react-icons/lu";
import "./QrPix.css";

/**
 * No lugar do QR Code enquanto a chave Pix ainda não chegou (rede lenta). Só
 * avisa: o botão de receber continua valendo, como antes do QR Code.
 */
export default function CarregandoQrPix() {
  return (
    <p className="qr-pix__carregando" role="status">
      <LuLoaderCircle aria-hidden="true" />
      <span>Carregando o QR Code do Pix...</span>
    </p>
  );
}
