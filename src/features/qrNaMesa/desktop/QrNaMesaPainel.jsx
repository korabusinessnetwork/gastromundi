import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { LuArrowLeft, LuExternalLink, LuLockOpen, LuPrinter, LuRefreshCw } from "react-icons/lu";
import { useCaixa, useConfig, useSessao } from "@/context/AppContext";
import { nuncaFoiAberto, podeAbrirOCaixa } from "@/features/configuracoes/regras/primeirosPassos";
import { nomeExibicaoTenant } from "@/lib/tema";
import { useQrNaMesa } from "@/features/qrNaMesa/hooks/useQrNaMesa";
import { categoriasDoCardapio } from "@/features/qrNaMesa/regras/mesaDoCliente";
import { mesmasCategorias } from "@/features/qrNaMesa/regras/configuracao";
import { enderecoDaMesa, rotuloDaMesa } from "@/features/qrNaMesa/regras/enderecoDaMesa";
import CardapioDaMesa from "@/features/qrNaMesa/componentes/CardapioDaMesa";
import ConfirmarSaida from "./ConfirmarSaida";
import FolhaDeQrCodes from "./FolhaDeQrCodes";
import "./QrNaMesaPainel.css";

const produtos = (n) => `${n} ${n === 1 ? "produto" : "produtos"}`;

/**
 * QR Code na mesa, em Configurações, Mesas (rodada 301): três passos na ordem em que a
 * pessoa precisa deles, escolher o que o cliente vê, ligar e imprimir.
 *
 * Intuitivo porque a prévia fica ao lado das categorias e muda a cada marca, com o mesmo
 * cardápio que o cliente vai abrir: ninguém descobre depois de ligar que o consumo dos
 * funcionários estava à vista. Nada vem marcado, e o passo de imprimir só aparece quando
 * o QR Code impresso já vai funcionar. Com mudança por gravar, a prévia diz que o cliente
 * ainda vê a de antes, com o botão de salvar ali, e sair pergunta.
 */
export default function QrNaMesaPainel({ onVoltar }) {
  const { tenant, currentUser } = useSessao();
  // Quem já vendia sem nunca ter aberto o caixa trabalha com ele aberto na tela, e fechado
  // no banco: lá o cliente leria "O atendimento está fechado agora" sem ninguém entender.
  const { caixaNuncaAberto } = useConfig();
  const { sessaoAbertaEm } = useCaixa();
  const semCaixa = nuncaFoiAberto({ caixaNuncaAberto, sessaoAbertaEm });
  const abreCaixa = podeAbrirOCaixa(currentUser);
  const navigate = useNavigate();
  const qr = useQrNaMesa();
  const { fase, config, pedidos, previa, codigos, ocupado } = qr;
  const [rascunho, setRascunho] = useState(null); // null: como está salvo
  const [recado, setRecado] = useState("");
  const [erro, setErro] = useState("");
  const [trocando, setTrocando] = useState(null);
  const [folhas, setFolhas] = useState(null);
  const [saindo, setSaindo] = useState(false);

  const categorias = useMemo(() => categoriasDoCardapio(previa), [previa]);
  const existentes = categorias.map((c) => c.nome);
  // A categoria salva que saiu do cardápio não aparece na lista, e não conta como mudança.
  const salvas = config.categorias.filter((nome) => existentes.includes(nome));
  const escolhidas = existentes.filter((nome) => (rascunho ?? salvas).includes(nome));
  const mudou = !mesmasCategorias(escolhidas, salvas);

  const tentar = async (acao, certo) => {
    setErro("");
    setRecado("");
    const { error } = await acao();
    if (error) { setErro(error.message); return false; }
    setRecado(certo);
    return true;
  };
  const marcar = (nome) => setRascunho(escolhidas.includes(nome) ? escolhidas.filter((c) => c !== nome) : [...escolhidas, nome]);
  const ligar = async () => {
    if (await tentar(() => qr.salvar(true, escolhidas), "QR Code ligado. Agora imprima e coloque nas mesas.")) setRascunho(null);
  };
  const salvarCategorias = async () => {
    if (await tentar(() => qr.salvar(true, escolhidas), "Categorias salvas. O cliente já vê o cardápio novo.")) setRascunho(null);
  };
  const desligar = () => tentar(() => qr.salvar(false, null), "QR Code desligado. Os QR Codes impressos voltam a funcionar quando você ligar de novo.");
  const mudarPedidos = () => tentar(() => qr.salvarPedidos(!pedidos), pedidos
    ? `Pedido pelo celular desligado.${config.ligado ? " O cliente continua vendo o cardápio, chamando o garçom e pedindo a conta." : ""}`
    : "O cliente já pode mandar pedido pela mesa. Ele aparece na Frente de Caixa e no celular dos garçons para alguém conferir.");
  const trocar = async (mesa) => {
    setTrocando(null);
    await tentar(() => qr.trocar(mesa), `QR Code da ${rotuloDaMesa(mesa)} trocado. Imprima o novo e coloque na mesa.`);
  };

  const mesas = (codigos ?? []).map(({ mesa, codigo }) => ({ mesa, endereco: enderecoDaMesa(tenant?.slug, codigo) }));
  const semEndereco = mesas.some((m) => !m.endereco);
  const imprimir = (quais) => { setErro(""); setFolhas(quais); };
  const voltar = () => (mudou ? setSaindo(true) : onVoltar());
  const botaoSalvar = (onde = "") => (
    <button type="button" className={`qr-painel__botao qr-painel__botao--cheio${onde}`} onClick={salvarCategorias} disabled={ocupado || escolhidas.length === 0}>
      Salvar categorias
    </button>
  );

  return (
    <div className="qr-painel">
      <div className="qr-painel__cabecalho">
        <button type="button" className="qr-painel__voltar" onClick={voltar}><LuArrowLeft aria-hidden="true" /> Voltar às mesas</button>
        <div>
          <h2 className="qr-painel__titulo">QR Code na mesa</h2>
          <p className="qr-painel__ajuda">
            O cliente aponta a câmera do celular, vê o cardápio, chama o garçom e pede a conta. Sem baixar nada e sem cadastro.
          </p>
        </div>
      </div>

      {recado && <p className="qr-painel__recado" role="status">{recado}</p>}
      {erro && <p className="qr-painel__erro" role="alert">{erro}</p>}

      {fase === "sem-plano" && <p className="qr-painel__cartao">O QR Code na mesa faz parte dos planos com Mesas e comandas.</p>}
      {fase === "indisponivel" && <p className="qr-painel__cartao">O QR Code na mesa ainda não está disponível para o seu estabelecimento. Tente mais tarde.</p>}
      {fase === "carregando" && <p className="qr-painel__cartao" role="status">Carregando…</p>}
      {fase === "erro" && (
        <div className="qr-painel__cartao">
          <p role="alert">{qr.erro}</p>
          <button type="button" className="qr-painel__botao" onClick={qr.carregar}>Tentar de novo</button>
        </div>
      )}

      {fase === "pronto" && categorias.length === 0 && (
        <p className="qr-painel__cartao">Nenhum produto à venda ainda. Cadastre o cardápio em Produtos e volte aqui.</p>
      )}

      {fase === "pronto" && categorias.length > 0 && (
        <>
          <div className="qr-painel__colunas">
            <div className="qr-painel__passos">
              <section className="qr-painel__cartao" aria-label="O que o cliente vê">
                <h3 className="qr-painel__passo">1. Marque o que o cliente vê</h3>
                <p className="qr-painel__ajuda">
                  Deixe de fora o que é só da equipe, como consumo de funcionário e taxa. Categoria nova só aparece depois que você marcar.
                </p>
                <ul className="qr-painel__categorias">
                  {categorias.map(({ nome, quantos }) => (
                    <li key={nome}>
                      <label className="qr-painel__categoria">
                        <input type="checkbox" checked={escolhidas.includes(nome)} onChange={() => marcar(nome)} disabled={ocupado} />
                        <span className="qr-painel__categoria-nome">{nome}</span>
                        <span className="qr-painel__categoria-quantos">{produtos(quantos)}</span>
                      </label>
                    </li>
                  ))}
                </ul>
                {/* Só na tela estreita, em que a prévia, com o botão dela, fica lá embaixo. */}
                {config.ligado && mudou && botaoSalvar(" qr-painel__salvar-estreito")}
              </section>

              <section className="qr-painel__cartao" aria-label="Ligar ou desligar">
                <h3 className="qr-painel__passo">2. Ligue</h3>
                {semCaixa && (
                  <div className="qr-painel__linha qr-painel__atencao">
                    <p>
                      O caixa ainda não foi aberto. Até lá o cliente vê o cardápio, mas não consegue chamar o garçom nem pedir a conta.
                      {!abreCaixa && " Peça ao responsável para abrir."}
                      {/* Abrir o caixa é em outra tela, e as categorias marcadas se perderiam. */}
                      {abreCaixa && mudou && ` ${config.ligado ? "Salve as categorias" : "Ligue o QR Code"} primeiro, e o botão de abrir o caixa aparece aqui.`}
                    </p>
                    {abreCaixa && !mudou && (
                      <button type="button" className="qr-painel__botao" onClick={() => navigate("/app/pdv", { state: { abrirCaixa: true } })}>
                        <LuLockOpen aria-hidden="true" /> Abrir caixa
                      </button>
                    )}
                  </div>
                )}
                {config.ligado ? (
                  <div className="qr-painel__linha">
                    <p className="qr-painel__ajuda"><strong className="qr-painel__ligado">Ligado</strong> Os QR Codes das mesas estão funcionando. Os chamados só entram com o caixa aberto.</p>
                    <button type="button" className="qr-painel__botao" onClick={desligar} disabled={ocupado}>Desligar</button>
                  </div>
                ) : (
                  <div className="qr-painel__linha">
                    <p className="qr-painel__ajuda">{escolhidas.length === 0 ? "Marque pelo menos uma categoria no passo 1." : "Confira como fica no celular do cliente. Quando estiver como você quer, ligue."}</p>
                    <button type="button" className="qr-painel__botao qr-painel__botao--cheio" onClick={ligar} disabled={ocupado || escolhidas.length === 0}>
                      Ligar o QR Code
                    </button>
                  </div>
                )}
              </section>

              {/* Rodada 320. Vale na hora, separada das categorias e de ligar o QR Code. */}
              {pedidos !== null && (
                <section className="qr-painel__cartao" aria-label="Pedido pelo celular">
                  <h3 className="qr-painel__passo">Deixar o cliente pedir pelo celular</h3>
                  <div className="qr-painel__linha">
                    {pedidos && !config.ligado ? (
                      <p className="qr-painel__ajuda">Com o QR Code desligado, o cliente não consegue pedir. Volta a valer quando você ligar o QR Code.</p>
                    ) : (
                      <p className="qr-painel__ajuda">
                        {pedidos && <strong className="qr-painel__ligado">Ligado</strong>}
                        O cliente escolhe e manda, e a mesa aparece na Frente de Caixa e no celular dos garçons. Nada vai sozinho para a cozinha: alguém da equipe confere e lança na comanda.
                        {!config.ligado && " Ligue o QR Code primeiro."}
                      </p>
                    )}
                    {pedidos ? (
                      <button type="button" className="qr-painel__botao" onClick={mudarPedidos} disabled={ocupado} aria-label="Desligar o pedido pelo celular">Desligar</button>
                    ) : (
                      <button type="button" className="qr-painel__botao" onClick={mudarPedidos} disabled={ocupado || !config.ligado}>Ligar o pedido pelo celular</button>
                    )}
                  </div>
                </section>
              )}
            </div>

            <section className="qr-painel__previa" aria-label="Prévia do celular do cliente">
              <h3 className="qr-painel__passo">Como fica no celular</h3>
              {config.ligado && mudou && (
                <div className="qr-painel__por-salvar">
                  <p>O cliente ainda vê o cardápio de antes. Salve para mudar.</p>
                  {escolhidas.length === 0 && <p>Marque pelo menos uma categoria para poder salvar.</p>}
                  {botaoSalvar()}
                </div>
              )}
              <div className="qr-painel__celular">
                <CardapioDaMesa
                  itens={previa.filter((item) => escolhidas.includes(item.categoria))}
                  vazio="Marque uma categoria para ver aqui como fica no celular do cliente."
                  pedido={pedidos ? { exemplo: true } : null}
                />
              </div>
            </section>
          </div>

          {config.ligado && (
            <section className="qr-painel__cartao" aria-label="Imprimir">
              <h3 className="qr-painel__passo">3. Imprima e coloque nas mesas</h3>
              {qr.erroCodigos && (
                <div className="qr-painel__linha">
                  <p role="alert">{qr.erroCodigos}</p>
                  <button type="button" className="qr-painel__botao" onClick={qr.carregarCodigos}>Tentar de novo</button>
                </div>
              )}
              {!qr.erroCodigos && codigos === null && <p className="qr-painel__ajuda" role="status">Preparando os QR Codes…</p>}
              {mesas.length === 0 && codigos !== null && <p className="qr-painel__ajuda">Cadastre as mesas primeiro: toque em Voltar às mesas. Cada uma ganha o seu QR Code.</p>}
              {semEndereco && <p className="qr-painel__erro" role="alert">O endereço do estabelecimento na internet ainda não foi configurado, e o QR Code não abriria. Fale com o suporte.</p>}
              {mesas.length > 0 && !semEndereco && (
                <>
                  <div className="qr-painel__linha">
                    <p className="qr-painel__ajuda">Seis por folha A4, prontos para recortar. Pode ser em preto e branco.</p>
                    <button type="button" className="qr-painel__botao qr-painel__botao--cheio" onClick={() => imprimir(mesas)} disabled={folhas !== null}>
                      <LuPrinter aria-hidden="true" /> {mesas.length === 1 ? "Imprimir o QR Code da mesa" : `Imprimir os QR Codes das ${mesas.length} mesas`}
                    </button>
                  </div>
                  <ul className="qr-painel__mesas">
                    {mesas.map((m) => {
                      const nome = rotuloDaMesa(m.mesa);
                      return (
                        <li key={m.mesa} className="qr-painel__mesa">
                          {trocando === m.mesa ? (
                            <>
                              <p className="qr-painel__pergunta">
                                <strong>Trocar o QR Code da {nome}?</strong> O QR Code que está na mesa para de funcionar na hora, e você precisa imprimir o novo.
                              </p>
                              <span className="qr-painel__acoes">
                                <button type="button" className="qr-painel__botao" onClick={() => setTrocando(null)}>Cancelar</button>
                                <button type="button" className="qr-painel__botao qr-painel__botao--perigo" onClick={() => trocar(m.mesa)}>Sim, trocar</button>
                              </span>
                            </>
                          ) : (
                            <>
                              <span className="qr-painel__mesa-nome">{nome}</span>
                              <span className="qr-painel__acoes">
                                <a className="qr-painel__botao" href={m.endereco} target="_blank" rel="noopener noreferrer" aria-label={`Ver a página da ${nome} como o cliente`}>
                                  <LuExternalLink aria-hidden="true" /> Ver
                                </a>
                                <button type="button" className="qr-painel__botao" onClick={() => imprimir([m])} disabled={folhas !== null} aria-label={`Imprimir o QR Code da ${nome}`}>
                                  <LuPrinter aria-hidden="true" /> Imprimir
                                </button>
                                <button type="button" className="qr-painel__botao" onClick={() => setTrocando(m.mesa)} disabled={ocupado} aria-label={`Trocar o QR Code da ${nome}`}>
                                  <LuRefreshCw aria-hidden="true" /> Trocar
                                </button>
                              </span>
                            </>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </section>
          )}
        </>
      )}

      {saindo && <ConfirmarSaida ligado={config.ligado} onContinuar={() => setSaindo(false)} onSair={onVoltar} />}

      {folhas && (
        <FolhaDeQrCodes
          folhas={folhas}
          nome={nomeExibicaoTenant(tenant?.tema, tenant?.nome)}
          onFim={() => setFolhas(null)}
          onErro={() => { setFolhas(null); setErro("Não deu para preparar a impressão. Tente de novo."); }}
        />
      )}
    </div>
  );
}
