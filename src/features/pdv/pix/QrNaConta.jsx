import { useEffect, useState } from "react";
import { LuCircleCheck, LuDownload, LuReceipt, LuTriangleAlert } from "react-icons/lu";
import { useConfig, useSessao } from "@/context/AppContext";
import { ehGerencia } from "@/constants/roles";
import { useConfigImpressaoGravada } from "@/features/impressao/hooks/useConfigImpressaoGravada";
import { useSalvarSecao } from "@/features/impressao/hooks/useSalvarSecao";
import { METODOS_PADRAO } from "@/features/pdv/regras/pagamento";
import { pixNaMaquininha } from "@/features/pdv/regras/pixNaMaquininha";
import { COMO_LER_DE_NOVO } from "@/lib/dados/leituraConferida";
import { passaPeloPrograma } from "@/features/impressao/regras/drivers";
import { koraPrinterPronto, programaImprimeQrCode } from "@/features/ponte/dados/ponte";
import { ENDERECO_DOWNLOAD_PONTE } from "@/features/ponte/regras/ponteDownload";
import PreviaDaConta from "./PreviaDaConta";
import "./QrNaConta.css";

/**
 * Liga ou desliga o QR Code do Pix na conta impressa, no cartão da chave Pix
 * (rodada 323). Nasce desligado: muda o papel de quem já usa o sistema, e quem
 * decide é o dono.
 *
 * Por que é intuitivo: mora com a chave Pix, que é onde o dono procura o QR
 * Code; é uma chave só, que diz o que acontece em cada posição; e o papel aparece
 * antes de ligar.
 *
 * @param {{ nome: string }} p quem recebe, como está no cadastro da chave
 */
export default function QrNaConta({ nome }) {
  const { currentUser, isMobile, addonHabilitado } = useSessao();
  const { meiosPagamento, metodosTef } = useConfig();
  const { gravada, carregando, erroCarga, carregar, salvar } = useConfigImpressaoGravada();
  const { salvando, aviso, salvar: gravar } = useSalvarSecao((pixNaConta) => salvar({ pixNaConta }));
  const [vendo, setVendo] = useState(false);
  const [programaAntigo, setProgramaAntigo] = useState(false);
  const ligado = gravada?.pixNaConta === true;
  const podeMudar = ehGerencia(currentUser);
  const aceitaPix = (meiosPagamento?.length ? meiosPagamento : METODOS_PADRAO).includes("pix");
  // Com um destes, a conta sai sem ele mesmo com a chave ligada: a tela não promete o contrário.
  const impedimento = pixNaMaquininha({ tefLigado: addonHabilitado?.("tef"), metodosTef })
    ? "O Pix está marcado para passar na maquininha, então a conta sai sem o QR Code."
    : aceitaPix ? null : "O Pix está desligado nas formas de pagamento, então a conta sai sem o QR Code.";

  // Só o computador do caixa tem o programa da impressora, e a versão dele só
  // importa se a conta passa por ele: pela janela do navegador o QR Code sai.
  const procurarPrograma = ligado && !isMobile;
  const driver = gravada?.perfilImpressora?.driver;
  useEffect(() => {
    if (!procurarPrograma) return undefined;
    let vale = true;
    Promise.all([programaImprimeQrCode(), koraPrinterPronto()]).then(([sabe, pronto]) => {
      if (vale) setProgramaAntigo(sabe === false && passaPeloPrograma(pronto, { driver }));
    });
    return () => { vale = false; setProgramaAntigo(false); };
  }, [procurarPrograma, driver]);

  return (
    <div className="qr-na-conta">
      {carregando && !gravada && <p className="chave-pix__ajuda" role="status">Carregando...</p>}

      {erroCarga && (
        <div className="chave-pix__linha">
          <p className="chave-pix__erro" role="alert">Não deu para ler se a conta sai com o QR Code. {COMO_LER_DE_NOVO}</p>
          <button type="button" className="chave-pix__btn" onClick={carregar}>Tentar de novo</button>
        </div>
      )}

      {gravada && !erroCarga && (
        <>
          <div className="qr-na-conta__linha">
            <div className="qr-na-conta__textos">
              <h4 className="qr-na-conta__titulo"><LuReceipt aria-hidden="true" /> <span id="qr-na-conta-rotulo">Imprimir o QR Code do Pix na conta</span></h4>
              <span className="chave-pix__ajuda">
                {impedimento && "Hoje a conta sai sem ele, com a chave ligada ou desligada."}
                {!impedimento && (ligado
                  ? "A conta sai com o QR Code do valor dela, e o cliente paga da mesa. Você confere a entrada no aplicativo do seu banco, como hoje."
                  : "Hoje a conta sai sem ele. Ligue para o cliente pagar com Pix da mesa, com o valor certo.")}
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={ligado}
              aria-labelledby="qr-na-conta-rotulo"
              disabled={!podeMudar || salvando}
              onClick={() => gravar(!ligado)}
              className={`qr-na-conta__chave${ligado ? " qr-na-conta__chave--ligada" : ""}`}
            >
              <span className="qr-na-conta__bolinha" />
            </button>
          </div>

          {!podeMudar && <p className="chave-pix__nota">Só o gerente e o administrador ligam ou desligam o QR Code na conta.</p>}
          {aviso === "salvo" && <p className="chave-pix__ok" role="status"><LuCircleCheck aria-hidden="true" /> <span>{impedimento ? "Salvo." : "Salvo, vale na próxima conta."}</span></p>}
          {aviso?.mensagem && (
            <div className="chave-pix__linha">
              <p className="chave-pix__erro" role="alert">{aviso.mensagem}</p>
              {aviso.carregarDeNovo && <button type="button" className="chave-pix__btn" onClick={carregar}>Carregar de novo</button>}
            </div>
          )}

          {impedimento && (
            <p className="qr-na-conta__atencao"><LuTriangleAlert aria-hidden="true" /> <span>{impedimento}</span></p>
          )}
          {programaAntigo && (
            <div className="qr-na-conta__atencao">
              <LuTriangleAlert aria-hidden="true" />
              <div>
                <p>
                  O Kora Printer deste computador é de uma versão que ainda não imprime o QR Code: a conta sai certa, só que
                  sem ele. Abra a janela do Kora Printer e toque em Procurar atualização.
                </p>
                {ENDERECO_DOWNLOAD_PONTE && (
                  <a href={ENDERECO_DOWNLOAD_PONTE} target="_blank" rel="noreferrer" className="qr-na-conta__baixar">
                    <LuDownload aria-hidden="true" /> Baixar o Kora Printer
                  </a>
                )}
              </div>
            </div>
          )}
          {ligado && (
            <ul className="qr-na-conta__dicas">
              <li>Antes de usar com clientes, imprima uma conta e leia o QR Code com o seu banco. Impressora antiga pode não saber desenhar.</li>
              <li>Conta dividida sai sem ele: o de cada parte aparece na tela do caixa.</li>
              <li>Se a conta mudar, ou se você trocar a chave Pix, recolha o papel que já está na mesa: o QR Code impresso continua com o valor e a chave de antes.</li>
            </ul>
          )}

          <button type="button" className="chave-pix__btn" aria-expanded={vendo} onClick={() => setVendo((v) => !v)}>
            {vendo ? "Fechar o exemplo" : "Ver como fica"}
          </button>
          {vendo && <PreviaDaConta config={gravada} nome={nome} />}
        </>
      )}
    </div>
  );
}
