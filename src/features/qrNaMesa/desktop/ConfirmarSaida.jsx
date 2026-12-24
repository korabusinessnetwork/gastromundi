import { createPortal } from "react-dom";
import { fecharAoClicarFora } from "@/lib/overlayFechar";
import "./ConfirmarSaida.css";

/** Sair com categorias por gravar: o mesmo aviso do editor de grupos do delivery. */
export default function ConfirmarSaida({ ligado, onContinuar, onSair }) {
  return createPortal(
    <div className="qr-saida__fundo" {...fecharAoClicarFora(onContinuar)}>
      <div className="qr-saida" role="dialog" aria-modal="true" aria-labelledby="qr-saida-titulo">
        <h2 id="qr-saida-titulo" className="qr-saida__titulo">Alterações não salvas</h2>
        <p>
          {ligado
            ? "Você tem alterações não salvas nas categorias. Se sair agora, elas serão descartadas, e o cliente continua vendo o cardápio de antes."
            : "Você marcou categorias. Elas só ficam guardadas quando você liga o QR Code. Se sair agora, a escolha será descartada."}
        </p>
        <div className="qr-saida__botoes">
          <button type="button" className="qr-saida__botao" onClick={onContinuar} autoFocus>Continuar editando</button>
          <button type="button" className="qr-saida__botao qr-saida__botao--perigo" onClick={onSair}>Descartar e sair</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
