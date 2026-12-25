import { useEffect, useState } from "react";
import { LuPrinter, LuCircleCheck, LuTriangleAlert, LuDownload, LuLoaderCircle } from "react-icons/lu";
import { lerConfigImpressaoPonte, importarConfigImpressaoPonte, esquecerProntoKoraPrinter, programaImprimeQrCode } from "@/features/ponte/dados/ponte";
import { buscarConfigImpressao } from "@/features/impressao/dados/impressao";
import { COMO_LER_DE_NOVO } from "@/lib/dados/leituraConferida";
import { passaPeloPrograma } from "@/features/impressao/regras/drivers";
import { configParaKoraPrinter } from "@/features/impressao/regras/motorDocumento";
import { ENDERECO_DOWNLOAD_PONTE } from "@/features/ponte/regras/ponteDownload";
import { usePixNoCaixa } from "@/features/pdv/pix/usePixNoCaixa";
import "./ImpressaoNoKoraPrinter.css";

// Desde 2026-11-30 as impressoras, as áreas (cozinha, bar...), o que vai para
// cada área e o layout do papel são configurados no Kora Printer, o programa
// do computador do caixa. Esta tela diz em que pé ele está neste computador e
// a próxima ação: instalar, levar a configuração que já existia, ou abrir o
// Kora Printer para mudar.
export default function ImpressaoNoKoraPrinter() {
  const [estado, setEstado] = useState("procurando"); // procurando | pronto | sem_config | ausente
  const [levando, setLevando] = useState(false);
  const [erro, setErro] = useState("");
  // Com o Pix na maquininha, ou fora das formas de pagamento, atualizar não faria o QR Code sair.
  const { naMaquininha, aceitaPix } = usePixNoCaixa();
  const [semQrCode, setSemQrCode] = useState(false); // a conta com o QR Code do Pix passa por esta versão, que não o imprime

  const conferir = async () => {
    setEstado("procurando");
    const { data, error } = await lerConfigImpressaoPonte();
    const versaoAntiga = !error && Boolean(data) && (await programaImprimeQrCode()) === false;
    const config = versaoAntiga ? (await buscarConfigImpressao()).data : null;
    setSemQrCode(config?.pixNaConta === true && passaPeloPrograma(data.pronto, config.perfilImpressora));
    setEstado(error || !data ? "ausente" : data.pronto ? "pronto" : "sem_config");
  };
  useEffect(() => { conferir(); }, []);

  const levarConfiguracao = async () => {
    setLevando(true); setErro("");
    const { data, error } = await buscarConfigImpressao({ comProva: true });
    if (error) {
      setLevando(false);
      setErro(`Não deu para ler a configuração que está no sistema. ${COMO_LER_DE_NOVO}`);
      return;
    }
    const config = configParaKoraPrinter(data);
    if (!config) {
      setLevando(false);
      setErro("Este sistema não tinha impressora configurada. Escolha as impressoras direto no Kora Printer.");
      return;
    }
    const r = await importarConfigImpressaoPonte(config);
    esquecerProntoKoraPrinter();
    setLevando(false);
    if (r.error) { setErro(r.error.message || "Não deu para levar a configuração. Tente de novo."); return; }
    conferir();
  };

  return (
    <section className="impressao-kora" aria-live="polite">
      <div className="impressao-kora__topo">
        <LuPrinter size={22} aria-hidden="true" className="impressao-kora__icone" />
        <div>
          <h2 className="impressao-kora__titulo">As impressoras agora ficam no Kora Printer</h2>
          <p className="impressao-kora__ajuda">
            Impressoras, áreas (caixa, cozinha, bar), o que sai em cada área e o layout do papel são escolhidos no
            Kora Printer, o programa do computador do caixa. Abra pelo ícone perto do relógio do Windows.
          </p>
        </div>
      </div>

      {estado === "procurando" && (
        <p className="impressao-kora__estado"><LuLoaderCircle size={16} className="impressao-kora__gira" aria-hidden="true" /> Procurando o Kora Printer neste computador...</p>
      )}

      {estado === "pronto" && (
        <p className="impressao-kora__estado impressao-kora__estado--ok"><LuCircleCheck size={16} aria-hidden="true" /> O Kora Printer deste computador está configurado e imprimindo.</p>
      )}

      {estado === "sem_config" && (
        <div className="impressao-kora__bloco">
          <p className="impressao-kora__estado impressao-kora__estado--alerta"><LuTriangleAlert size={16} aria-hidden="true" /> O Kora Printer está aberto, mas ainda sem impressoras.</p>
          <p className="impressao-kora__ajuda">Se este sistema já tinha as impressoras configuradas, leve tudo para o Kora Printer com um toque. Ele também faz isso sozinho na primeira impressão.</p>
          <div className="impressao-kora__acoes">
            <button type="button" className="impressao-kora__btn impressao-kora__btn--pri" onClick={levarConfiguracao} disabled={levando}>
              {levando ? "Levando..." : "Levar a configuração para o Kora Printer"}
            </button>
          </div>
        </div>
      )}

      {estado === "ausente" && (
        <div className="impressao-kora__bloco">
          <p className="impressao-kora__estado impressao-kora__estado--alerta"><LuTriangleAlert size={16} aria-hidden="true" /> O Kora Printer não está aberto neste computador.</p>
          <p className="impressao-kora__ajuda">Sem ele, os papéis saem pela janela de impressão do navegador. Com ele, saem direto na impressora térmica, cada um na sua área.</p>
          <div className="impressao-kora__acoes">
            {ENDERECO_DOWNLOAD_PONTE && (
              <a href={ENDERECO_DOWNLOAD_PONTE} target="_blank" rel="noreferrer" className="impressao-kora__btn impressao-kora__btn--pri">
                <LuDownload size={16} aria-hidden="true" /> Baixar o Kora Printer
              </a>
            )}
            <button type="button" className="impressao-kora__btn" onClick={conferir}>Procurar de novo</button>
          </div>
        </div>
      )}

      {semQrCode && aceitaPix && !naMaquininha && estado !== "procurando" && (
        <div className="impressao-kora__bloco">
          <p className="impressao-kora__estado impressao-kora__estado--alerta"><LuTriangleAlert size={16} aria-hidden="true" className="impressao-kora__icone-alerta" /> <span>Esta versão do Kora Printer ainda não imprime o QR Code do Pix na conta. Abra a janela dele e toque em Procurar atualização.</span></p>
          {ENDERECO_DOWNLOAD_PONTE && (
            <div className="impressao-kora__acoes">
              <a href={ENDERECO_DOWNLOAD_PONTE} target="_blank" rel="noreferrer" className="impressao-kora__btn">
                <LuDownload size={16} aria-hidden="true" /> Baixar o Kora Printer
              </a>
            </div>
          )}
        </div>
      )}

      <p className="impressao-kora__ajuda">
        O QR Code do Pix na conta que vai para a mesa você liga em Configurações, Meios de Pagamento, junto da chave Pix.
      </p>

      {erro && <div className="impressao-kora__erro" role="alert">{erro}</div>}
    </section>
  );
}
