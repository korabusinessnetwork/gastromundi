import { useEffect, useRef, useState } from "react";
import { LuCheck, LuCloudOff, LuCopy, LuShieldCheck } from "react-icons/lu";
import { montarSvgQrCode } from "@/lib/qrCodeSvg";
import { formatarReais } from "@/lib/dinheiro";
import "./QrPix.css";

/**
 * O QR Code de uma cobrança em Pix: o valor, o código e quem recebe. Usado no
 * caixa do computador, na venda rápida do celular e no teste do cadastro.
 *
 * O desenho e o "copiado" ficam presos ao código deles: quando o valor muda, o
 * QR Code antigo some na hora, e o cliente nunca lê o valor de antes.
 *
 * `children` troca o texto de baixo (o cadastro explica o teste). `rolar` traz o
 * QR Code para a tela quando ele aparece; o cadastro desliga enquanto a pessoa
 * ainda digita. `daCopia`: a chave é a guardada no aparelho, sem conferir com o
 * banco, e pode ter sido trocada. O aviso tem duas formas, e aparece uma por vez:
 * a curta cabe numa linha, para o painel baixo do caixa (CheckoutView.css).
 */
export default function QrPix({ codigo, valor, nome, titulo, rolar = true, daCopia = false, children }) {
  const [desenho, setDesenho] = useState(null); // { codigo, svg } ou { codigo, falhou }
  const [copia, setCopia] = useState(null);     // { codigo, ok }
  const quadro = useRef(null);

  useEffect(() => {
    let vale = true;
    // Quatro módulos de borda clara: sem ela muita câmera não acha o código.
    montarSvgQrCode(codigo, { margin: 4 }).then(
      (svg) => { if (vale) setDesenho({ codigo, svg }); },
      () => { if (vale) setDesenho({ codigo, falhou: true }); },
    );
    return () => { vale = false; };
  }, [codigo]);

  // O QR Code pode nascer abaixo da dobra (celular, conta dividida): a próxima
  // ação é mostrá-lo ao cliente, então ele vem para a tela. O alvo é o quadro do
  // código, e não o cartão, que em tela baixa não cabe inteiro; a folga para o
  // aviso de baixo e para o rodapé fixo é o scroll-margin do CSS.
  useEffect(() => {
    if (rolar) quadro.current?.scrollIntoView?.({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só quando o QR Code aparece, não a cada mudança
  }, []);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(codigo);
      setCopia({ codigo, ok: true });
    } catch {
      setCopia({ codigo, ok: false });
    }
  };

  const atual = desenho?.codigo === codigo ? desenho : null;
  const copiaAtual = copia?.codigo === codigo ? copia : null;

  return (
    <section className="qr-pix" aria-label={`Pix de ${formatarReais(valor)}`}>
      <div className="qr-pix__cabeca">
        <div className="qr-pix__textos">
          {titulo ? <span className="qr-pix__titulo">{titulo}</span> : null}
          <strong className="qr-pix__valor">{formatarReais(valor)}</strong>
          <span className="qr-pix__nome">Recebe: {nome}</span>
        </div>
        <button type="button" className="qr-pix__copiar" onClick={copiar}>
          {copiaAtual?.ok ? <LuCheck aria-hidden="true" /> : <LuCopy aria-hidden="true" />}
          {copiaAtual?.ok ? "Código copiado" : "Copiar código"}
        </button>
      </div>
      {copiaAtual && !copiaAtual.ok ? (
        <label className="qr-pix__manual">
          <span>Copie o código daqui:</span>
          <textarea readOnly rows={4} value={codigo} onFocus={(e) => e.target.select()} />
        </label>
      ) : null}

      {daCopia ? (
        <p className="qr-pix__guardada">
          <LuCloudOff aria-hidden="true" />
          <span className="qr-pix__guardada-longa">Não deu para atualizar a chave Pix, usando a que está guardada neste aparelho.</span>
          <span className="qr-pix__guardada-curta">Usando a chave Pix guardada aqui.</span>
        </p>
      ) : null}

      <div ref={quadro} className="qr-pix__quadro">
        {atual?.svg ? (
          <img
            className="qr-pix__codigo"
            src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(atual.svg)}`}
            alt={`QR Code do Pix de ${formatarReais(valor)}`}
          />
        ) : atual?.falhou ? (
          <p className="qr-pix__falha" role="alert">
            Não deu para desenhar o QR Code. Copie o código e mande para o cliente, ou cobre pela sua plaquinha.
          </p>
        ) : null}
      </div>

      {children ?? (
        <p className="qr-pix__conferir">
          <LuShieldCheck aria-hidden="true" />
          <span>Confira a entrada no aplicativo do seu banco, nunca no comprovante do cliente.</span>
        </p>
      )}
    </section>
  );
}
