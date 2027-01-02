import { useState, useMemo, useCallback, useEffect } from "react";
import { useSessao } from "@/context/AppContext";
import { montarCupomPreNota } from "@/features/impressao/dados/impressao";
import { useConfigImpressaoGravada } from "@/features/impressao/hooks/useConfigImpressaoGravada";
import { COMO_LER_DE_NOVO } from "@/lib/dados/leituraConferida";
import { useSalvarSecao } from "@/features/impressao/hooks/useSalvarSecao";
import {
  TIPOS_BLOCO,
  LAYOUT_COMANDA_PADRAO,
  layoutComandaDeConfig,
  completarLayoutComanda,
  normalizarLayoutComanda,
  configLegadoDeLayout,
  blocoNovo,
  resolverBlocosComanda,
  largurasEmCaracteres,
} from "@/features/impressao/regras/layoutComanda";
import { comQrCodeDesenhado, gerarHtmlComPerfil } from "@/features/impressao/regras/drivers/browserRaster";
import { QR_CODE_DE_EXEMPLO, VENDA_EXEMPLO } from "@/features/impressao/regras/contaDeExemplo";
import { montarPapelEscpos } from "@/features/impressao/regras/escposFormatador";
import { colunasEscpos } from "@/features/impressao/regras/largura";
import { logoUrlTenant, nomeExibicaoTenant } from "@/lib/tema";
import { novoUid } from "@/lib/uidLista";
import BlocoComanda from "./BlocoComanda";
import NaoSalvou from "./NaoSalvou";
import { LuCircleCheck, LuCircleAlert, LuRefreshCw, LuPlus, LuRotateCcw, LuType } from "react-icons/lu";
import "./LayoutComanda.css";

/**
 * Editor do layout da comanda — o papel que vai para a mão do cliente,
 * montado bloco a bloco pelo dono: o que aparece, em que ordem, como e
 * com que texto.
 *
 * Por que uma PILHA de blocos e não uma tela livre de arrastar em
 * qualquer posição: papel térmico é uma coluna de largura fixa (32 ou
 * 48 caracteres) e a impressora imprime linha a linha. Uma tela livre
 * mostraria um resultado que a impressora não sabe reproduzir — e a
 * pré-visualização passaria a mentir, que é o pior que uma tela dessas
 * pode fazer.
 *
 * A pré-visualização passa pelo MESMO caminho da impressão de verdade
 * (`montarCupomPreNota` → renderizador), nas duas saídas: o papel do
 * navegador e o texto puro da térmica. Ver `lib/impressao/layoutComanda.js`.
 *
 * Multi-tenant (decisão 017): nome e logo vêm do tenant, nunca do código.
 */

// Blocos que o dono acrescenta quantas vezes quiser. Os demais já
// nascem na lista (ligados ou não) — ver `completarLayoutComanda`.
const ADICIONAVEIS = [
  { tipo: "texto", rotulo: "Texto livre", Icone: LuType },
  { tipo: "separador", rotulo: "Linha divisória", Icone: LuPlus },
  { tipo: "espaco", rotulo: "Espaço em branco", Icone: LuPlus },
];

/** Os blocos do editor: os que a comanda tem, na ordem do papel, e os que ela pode ter. */
const blocosDaConfig = (config) => completarLayoutComanda(layoutComandaDeConfig(config));

const mesmoLayout = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export default function LayoutComanda() {
  const { tenant } = useSessao();

  const [blocos, setBlocos] = useState([]);
  const [selecionado, setSelecionado] = useState(null);
  const [confirmandoPadrao, setConfirmandoPadrao] = useState(false);
  const [visao, setVisao] = useState("papel"); // papel | termica
  // Índice do bloco em movimento. É estado, e não ref, porque a lista
  // precisa se redesenhar durante o arrasto: é o que apaga o bloco de
  // origem e acende a marca de destino.
  const [arrastando, setArrastando] = useState(null);
  // Índice da linha que está com a alça pressionada. Só ela fica
  // `draggable`, para clicar no olho/lixeira continuar sendo clique.
  const [pegando, setPegando] = useState(null);
  // Onde o bloco vai cair: {indice, posicao}. Existe para DESENHAR a
  // marca — sem ela o arrasto é cego, você solta e descobre depois.
  const [alvo, setAlvo] = useState(null);

  // Falha na LEITURA não pode virar tela normal com o layout de
  // fábrica: o dono veria um papel que não é o dele. Ela tranca a tela.
  const encherCampos = useCallback((config) => {
    setBlocos(blocosDaConfig(config));
    setSelecionado(null);
    // Quem imprime na térmica vê primeiro a saída da térmica: é a
    // dele que vale, e é a que não tem letra grande nem negrito.
    setVisao(config.perfilImpressora?.driver === "escpos-ponte" ? "termica" : "papel");
  }, []);
  const { gravada, carregando, erroCarga, carregar, salvar: gravarParte } = useConfigImpressaoGravada(encherCampos);

  // Só o que mudou nos blocos vai para o banco (rodada 254), com o espelho dos
  // campos antigos (endereço, CNPJ, rodapé, mostrar logo), que a identidade
  // resolvida ainda lê. Depois de salvar, o editor mostra o papel como ficou lá.
  const { salvando, aviso, limparAviso, salvar } = useSalvarSecao(async () => {
    const resposta = await gravarParte({ layoutComanda: blocos });
    if (resposta.config) {
      const ficaram = blocosDaConfig(resposta.config);
      const aberto = blocos.findIndex((b) => b.id === selecionado);
      setBlocos(ficaram);
      setSelecionado(ficaram[aberto]?.tipo === blocos[aberto]?.tipo ? ficaram[aberto]?.id ?? null : null);
    }
    return resposta;
  });

  const mexer = (proximos) => {
    setBlocos(proximos);
    limparAviso();
    setConfirmandoPadrao(false);
  };

  const alterarBloco = (id, patch) =>
    mexer(blocos.map((b) => (b.id === id ? { ...b, ...patch } : b)));

  const moverBloco = (indice, delta) => {
    const destino = indice + delta;
    if (destino < 0 || destino >= blocos.length) return;
    const proximos = [...blocos];
    [proximos[indice], proximos[destino]] = [proximos[destino], proximos[indice]];
    mexer(proximos);
  };

  const encerrarArrasto = () => {
    setArrastando(null);
    setPegando(null);
    setAlvo(null);
  };

  // A marca só aparece nas bordas que MOVEM alguma coisa: desenhar a
  // linha onde o bloco já está prometeria uma mudança que não acontece.
  const marcarAlvo = (indice, posicao) => {
    const origem = arrastando;
    if (origem == null) return;
    const destino = indice + (posicao === "depois" ? 1 : 0);
    const inerte = destino === origem || destino === origem + 1;
    setAlvo((atual) => {
      const proximo = inerte ? null : { indice, posicao };
      if (atual?.indice === proximo?.indice && atual?.posicao === proximo?.posicao) return atual;
      return proximo;
    });
  };

  // Solta o bloco ANTES ou DEPOIS da linha em que o cursor está — é a
  // mesma posição que a marca de destino desenhou durante o arrasto.
  const soltarEm = (destino, posicao) => {
    const origem = arrastando;
    encerrarArrasto();
    if (origem == null) return;

    const alvo = destino + (posicao === "depois" ? 1 : 0);
    // Cair na própria borda é ficar onde já estava: não é alteração e não
    // pode acender o botão "Salvar".
    if (alvo === origem || alvo === origem + 1) return;

    const proximos = [...blocos];
    const [movido] = proximos.splice(origem, 1);
    // Tirar o bloco da lista puxa para trás todo mundo que vinha depois
    // dele — inclusive o ponto de destino, quando fica adiante da origem.
    proximos.splice(alvo > origem ? alvo - 1 : alvo, 0, movido);
    mexer(proximos);
  };

  const removerBloco = (id) => {
    mexer(blocos.filter((b) => b.id !== id));
    setSelecionado((atual) => (atual === id ? null : atual));
  };

  // Bloco novo entra logo abaixo do que está selecionado (é ali que o
  // dono está olhando) e já abre aberto para ser preenchido.
  const adicionarBloco = (tipo) => {
    const modelo = blocoNovo(tipo, blocos);
    if (!modelo) return;
    // Id que nenhum outro aparelho usaria: com o próximo da lista, um texto criado
    // aqui e outro criado lá pareceriam o mesmo. Ao salvar, ele ganha o definitivo.
    const novo = { ...modelo, id: novoUid() };
    const indice = blocos.findIndex((b) => b.id === selecionado);
    const proximos = [...blocos];
    proximos.splice(indice >= 0 ? indice + 1 : proximos.length, 0, novo);
    mexer(proximos);
    setSelecionado(novo.id);
  };

  // Volta à ARRUMAÇÃO de fábrica (ordem, alinhamento, tamanho) sem mexer
  // no CONTEÚDO: o que o dono escreveu e o que ele escolheu imprimir
  // continuam. Apagar o endereço do papel num clique seria perda
  // silenciosa — quem clica aqui quer desentortar o layout, não parar de
  // imprimir os próprios dados. Bloco escondido por engano volta com um
  // clique no olho, à vista de todos na pré-visualização.
  const restaurarPadrao = () => {
    mexer(LAYOUT_COMANDA_PADRAO.map((padrao) => {
      const atual = blocos.find((b) => b.tipo === padrao.tipo);
      const restaurado = { ...padrao };
      if (atual) {
        restaurado.visivel = atual.visivel !== false;
        if (Object.prototype.hasOwnProperty.call(padrao, "texto")) restaurado.texto = atual.texto ?? padrao.texto;
      }
      return restaurado;
    }));
    setSelecionado(null);
  };

  // O que vai para o banco é o mesmo que alimenta a pré-visualização:
  // o dono salva exatamente o papel que está vendo. O botão compara com
  // o que está gravado, para não convidar a salvar o que já está lá.
  const paraSalvar = useMemo(() => normalizarLayoutComanda(blocos), [blocos]);
  const blocosSalvos = useMemo(() => gravada && blocosDaConfig(gravada), [gravada]);
  const alterado = blocosSalvos != null && !mesmoLayout(paraSalvar, blocosSalvos);

  const documento = useMemo(() => {
    const configPreview = {
      ...(gravada ?? {}),
      ...configLegadoDeLayout(paraSalvar),
      layoutComanda: paraSalvar,
    };
    // Rodada 323: com o QR Code do Pix ligado na conta, ele sai abaixo do TOTAL.
    const pix = gravada?.pixNaConta
      ? { codigo: QR_CODE_DE_EXEMPLO, valor: VENDA_EXEMPLO.total, nome: nomeExibicaoTenant(tenant?.tema, tenant?.nome) }
      : null;
    return montarCupomPreNota({ venda: VENDA_EXEMPLO, tenant, configImpressao: configPreview, pix });
  }, [paraSalvar, tenant, gravada]);

  // O desenho do QR Code fica pronto depois; o resto do papel não espera por ele.
  const [desenhado, setDesenhado] = useState(null); // { documento, comQr }
  useEffect(() => {
    if (!documento.pix) return undefined;
    let vale = true;
    comQrCodeDesenhado(documento).then((comQr) => { if (vale) setDesenhado({ documento, comQr }); });
    return () => { vale = false; };
  }, [documento]);
  const htmlPreview = useMemo(
    () => gerarHtmlComPerfil(desenhado?.documento === documento ? desenhado.comQr : documento, gravada?.perfilImpressora),
    [documento, desenhado, gravada],
  );

  // Colunas REAIS da impressora (48 no papel de 80mm, 32 no de 58mm).
  // Mandam em duas coisas: no texto da prévia e no tamanho da fonte com
  // que ele é exibido — sem isso a linha de 48 colunas não cabia na
  // moldura e os preços, que ficam na direita, sumiam atrás da rolagem.
  const colunas = colunasEscpos(gravada?.perfilImpressora?.larguraMm);


  const textoTermica = useMemo(() => {
    const { linhas, qrCode } = montarPapelEscpos(documento, colunas);
    if (!qrCode) return linhas.join("\n");
    const lugar = "[QR Code do Pix]";
    const desenho = lugar.padStart(Math.floor((colunas + lugar.length) / 2));
    return [...linhas.slice(0, qrCode.depoisDaLinha), ...qrCode.acima, desenho, ...qrCode.abaixo, ...linhas.slice(qrCode.depoisDaLinha)].join("\n");
  }, [documento, colunas]);

  // Na térmica as colunas só valem se o nome do produto couber inteiro
  // na coluna dele — senão o pedido sai empilhado, como sempre saiu.
  // Dizer isso é o que impede o dono de arrastar a divisória, ver a
  // térmica não mudar e achar que a tela está quebrada.
  const semColunasNaTermica = useMemo(() => {
    const itens = resolverBlocosComanda(documento?.layout, documento).find((b) => b.tipo === "itens");
    return Boolean(itens) && largurasEmCaracteres(itens.itens, colunas, itens.larguras, itens.unitario) == null;
  }, [documento, colunas]);

  // O papel cresce com a quantidade de itens, então a altura é medida
  // depois de montado em vez de cravada: iframe de altura fixa rolava por
  // dentro, dentro da moldura que também rola, e escondia o fim da
  // comanda. Mudar `srcDoc` recarrega o iframe e cai aqui de novo.
  const ajustarAlturaPapel = (e) => {
    const frame = e.currentTarget;
    const corpo = frame.contentDocument?.body;
    if (!corpo) return;
    frame.style.height = `${corpo.scrollHeight}px`;
  };

  // Ligar o bloco do logo sem logo cadastrada não dá erro nenhum — ele
  // só não sai. Sem este aviso o dono ficaria procurando na tela a
  // imagem que nunca existiu.
  const logoLigadoSemImagem =
    blocos.some((b) => b.tipo === "logo" && b.visivel !== false) && !logoUrlTenant(tenant?.tema);

  if (erroCarga) {
    return (
      <div className="layout-comanda__erro-carga">
        <LuCircleAlert size={20} />
        <div>
          <strong>Não deu para carregar o layout da comanda.</strong>
          <p>Nada foi alterado. {COMO_LER_DE_NOVO}</p>
        </div>
        <button type="button" className="layout-comanda__botao-recarregar" onClick={carregar}>
          <LuRefreshCw size={16} /> Tentar de novo
        </button>
      </div>
    );
  }

  if (carregando) {
    return <div className="layout-comanda__carregando">Carregando…</div>;
  }

  return (
    <div className="layout-comanda">
      <p className="layout-comanda__intro">
        Monte a comanda do cliente do jeito que você quiser: arraste para mudar a ordem, clique
        num bloco para editar e use o olho para escolher o que sai impresso. O papel ao lado
        muda junto. A via da cozinha não muda aqui, ela sai só com os itens, para o cozinheiro
        ler rápido.
      </p>

      <div className="layout-comanda__colunas">
        <div className="layout-comanda__editor">
          <h3 className="layout-comanda__titulo-secao">Blocos da comanda, de cima para baixo</h3>

          <fieldset disabled={salvando} className="layout-comanda__campos">
            <ul className="layout-comanda__lista">
              {blocos.map((bloco, i) => (
                <BlocoComanda
                  key={bloco.id}
                  bloco={bloco}
                  selecionado={selecionado === bloco.id}
                  primeiro={i === 0}
                  ultimo={i === blocos.length - 1}
                  removivel={TIPOS_BLOCO[bloco.tipo]?.repetivel === true}
                  arrastavel={pegando === i}
                  arrastado={arrastando === i}
                  alvo={alvo?.indice === i ? alvo.posicao : null}
                  onSelecionar={() => setSelecionado((atual) => (atual === bloco.id ? null : bloco.id))}
                  onAlterar={(patch) => alterarBloco(bloco.id, patch)}
                  onMover={(delta) => moverBloco(i, delta)}
                  onRemover={() => removerBloco(bloco.id)}
                  onPegar={() => setPegando(i)}
                  onLargar={() => setPegando((atual) => (atual === i ? null : atual))}
                  onArrastarInicio={() => setArrastando(i)}
                  onArrastarFim={encerrarArrasto}
                  onArrastarSobre={(posicao) => marcarAlvo(i, posicao)}
                  onSoltarAqui={(posicao) => soltarEm(i, posicao)}
                />
              ))}
            </ul>

            <div className="layout-comanda__adicionar">
              <span className="layout-comanda__rotulo-adicionar">Acrescentar:</span>
              {ADICIONAVEIS.map(({ tipo, rotulo, Icone }) => (
                <button key={tipo} type="button" onClick={() => adicionarBloco(tipo)} className="layout-comanda__btn-adicionar">
                  <Icone size={14} /> {rotulo}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="layout-comanda__acoes">
            <button
              type="button"
              onClick={salvar}
              disabled={salvando || !alterado}
              title={!alterado && !salvando ? "Nada mudou desde a última vez que você salvou" : undefined}
              className="layout-comanda__btn-salvar"
            >
              {salvando ? "Salvando…" : "Salvar layout"}
            </button>

            {confirmandoPadrao ? (
              <span className="layout-comanda__confirmar">
                Voltar à ordem e ao visual de fábrica? O que você escreveu e o que está
                imprimindo continuam; os blocos que você acrescentou serão removidos.
                <button type="button" onClick={restaurarPadrao} disabled={salvando} className="layout-comanda__btn-confirmar">
                  Sim, voltar ao padrão
                </button>
                <button type="button" onClick={() => setConfirmandoPadrao(false)} className="layout-comanda__btn-cancelar">
                  Cancelar
                </button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirmandoPadrao(true)} className="layout-comanda__btn-padrao">
                <LuRotateCcw size={14} /> Voltar ao padrão
              </button>
            )}

            {aviso === "salvo" && (
              <span className="layout-comanda__status layout-comanda__status--sucesso">
                <LuCircleCheck size={13} /> Salvo, a próxima comanda já sai assim
              </span>
            )}
            <NaoSalvou aviso={aviso} onCarregarDeNovo={carregar} />
            {!alterado && !salvando && aviso == null && (
              <span className="layout-comanda__ajuda">Tudo salvo.</span>
            )}
          </div>
        </div>

        {/* Pré-visualização — o mesmo caminho da impressão de verdade, nas
            duas saídas possíveis. Quem imprime na térmica precisa ver a
            térmica: lá não existe logo, letra grande nem negrito. */}
        <div className="layout-comanda__preview-coluna">
          <div className="layout-comanda__abas-preview" role="group" aria-label="Como vai sair">
            <button type="button" aria-pressed={visao === "papel"} onClick={() => setVisao("papel")}
                    className={`layout-comanda__aba${visao === "papel" ? " layout-comanda__aba--ativa" : ""}`}>
              No papel
            </button>
            <button type="button" aria-pressed={visao === "termica"} onClick={() => setVisao("termica")}
                    className={`layout-comanda__aba${visao === "termica" ? " layout-comanda__aba--ativa" : ""}`}>
              Na térmica
            </button>
          </div>

          <div className="layout-comanda__preview-moldura">
            {visao === "papel" ? (
              <iframe title="Pré-visualização da comanda" srcDoc={htmlPreview} onLoad={ajustarAlturaPapel}
                      className="layout-comanda__preview-iframe" />
            ) : (
              <pre className={`layout-comanda__preview-termica layout-comanda__preview-termica--c${colunas}`}>
                {textoTermica}
              </pre>
            )}
          </div>

          <div className="layout-comanda__ajuda">
            {visao === "papel"
              ? "Exemplo com uma venda de mentira. A largura e o tamanho da letra vêm da aba “Impressora e papel”."
              : "Como a impressora térmica imprime: só texto, na largura real do papel. Logo, tamanho de letra e negrito não existem nela."}
          </div>

          {visao === "termica" && semColunasNaTermica && (
            <div className="layout-comanda__ajuda">
              Aqui os nomes dos produtos não cabem em coluna dentro de {colunas} caracteres, então
              cada item sai em duas linhas: nome em cima, valor à direita embaixo. A largura das
              colunas continua valendo para a impressão pelo navegador.
            </div>
          )}

          {logoLigadoSemImagem && (
            <div className="layout-comanda__status layout-comanda__status--atencao">
              <LuCircleAlert size={13} />
              Este estabelecimento ainda não tem logo cadastrada, então o bloco “Logo” não sai no
              papel. Cadastre em Configurações → Identidade.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
