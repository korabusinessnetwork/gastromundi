import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { montarSvgQrCode } from "@/lib/qrCodeSvg";
import { useFuncaoEstavel } from "@/hooks/useFuncaoEstavel";
import { rotuloDaMesa } from "@/features/qrNaMesa/regras/enderecoDaMesa";
import "./FolhaDeQrCodes.css";

/**
 * A folha de QR Codes para recortar (rodada 301). Monta fora da tela, pede a impressão
 * ao navegador e se desmonta quando ela termina. Preto no branco e só com o nome do
 * estabelecimento: logo claro, feito para fundo escuro, sumiria no papel.
 *
 * @param {{ folhas: {mesa: string, endereco: string}[], nome: string, onFim: () => void, onErro: () => void }} p
 */
export default function FolhaDeQrCodes({ folhas, nome, onFim, onErro }) {
  const [desenhos, setDesenhos] = useState(null);
  const folha = useRef(null);
  const fim = useFuncaoEstavel(onFim);
  const falhou = useFuncaoEstavel(onErro);

  useEffect(() => {
    let ativo = true;
    // A margem branca do QR Code é parte dele: sem ela a câmera não acha os cantos.
    Promise.all(folhas.map(({ endereco }) => montarSvgQrCode(endereco, { margin: 4 }))).then(
      (svgs) => { if (ativo) setDesenhos(svgs.map((svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`)); },
      () => { if (ativo) falhou(); },
    );
    return () => { ativo = false; };
  }, [folhas, falhou]);

  useEffect(() => {
    if (!desenhos) return undefined;
    let ativo = true;
    document.documentElement.classList.add("imprimindo-qr");
    window.addEventListener("afterprint", fim);
    // O navegador imprime o que já desenhou: espera as imagens.
    const imagens = [...folha.current.querySelectorAll("img")].map((img) => img.decode?.().catch(() => {}));
    Promise.all(imagens).then(() => { if (ativo) window.print(); });
    return () => {
      ativo = false;
      window.removeEventListener("afterprint", fim);
      document.documentElement.classList.remove("imprimindo-qr");
    };
  }, [desenhos, fim]);

  if (!desenhos) return null;
  return createPortal(
    <div className="folha-qr" ref={folha}>
      {folhas.map(({ mesa }, i) => (
        <div key={mesa} className="folha-qr__cartao">
          <div className="folha-qr__nome">{nome}</div>
          <div className="folha-qr__mesa">{rotuloDaMesa(mesa)}</div>
          <img className="folha-qr__codigo" src={desenhos[i]} alt={`QR Code da ${rotuloDaMesa(mesa)}`} />
          <div className="folha-qr__ajuda">
            <strong>Aponte a câmera do celular</strong>
            Veja o cardápio, chame o garçom e peça a conta
          </div>
        </div>
      ))}
    </div>,
    document.body,
  );
}
