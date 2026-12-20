import { useId } from "react";
import { LuSparkles, LuX, LuFileUp } from "react-icons/lu";
import { useSessao, useCatalogo } from "@/context/AppContext";
import { useImportarCardapio } from "../hooks/useImportarCardapio";
import {
  fraseDaLeitura,
  fraseDoResumo,
  fraseDoDesfazer,
  prazoParaDesfazer,
  rotuloDoMetodo,
  fraseDaConfirmacaoDoDesfazer,
} from "../regras/conversaDoCardapio";
import { CADASTRO_AINDA_SENDO_LIGADO } from "@/features/importacao/dados/cardapioPeloJarvas";
import { faltamDepois } from "@/features/importacao/regras/planoDoCardapio";
import ImportarCardapioProgresso from "./ImportarCardapioProgresso";
import ImportarCardapioComparacao from "./ImportarCardapioComparacao";
import ImportarCardapioResumo from "./ImportarCardapioResumo";
import ImportarCardapioFala from "./ImportarCardapioFala";
import ImportarCardapioOpcao from "./ImportarCardapioOpcao";
import "./ImportarCardapio.css";

/**
 * O Jarvas cadastra o cardápio a partir de um PDF (rodada 218), numa conversa
 * guiada: mande o PDF, acompanhe a leitura, responda com botões como você
 * organiza o cardápio (só na primeira vez), resolva um a um os produtos
 * iguais ou parecidos com os que já existem, e confira o resumo, com o
 * Desfazer à vista.
 *
 * Por que é intuitivo: a próxima ação é sempre um botão grande com o que ele
 * faz escrito nele; cada pergunta aparece sozinha, na fala do Jarvas; o que
 * custa (a pergunta do dia) é dito antes e só acontece com confirmação; e
 * nada fica sem volta, porque o resumo traz o Desfazer e o prazo dele.
 *
 * Pronto para ser montado no painel do Jarvas: só precisa de `onFechar`, que
 * deve tirar o componente da tela. Fechar encerra a conversa (ajuste 3 da
 * revisão): o que a leitura ou o Jarvas devolverem depois é descartado, e
 * nada é gravado; a gravação que já saiu termina, e a tela avisa isso
 * enquanto grava.
 * @param {{ onFechar: () => void }} props
 */
export default function ImportarCardapio({ onFechar }) {
  const { currentUser, moduloHabilitado } = useSessao();
  const { recarregarProdutos } = useCatalogo();
  const conversa = useImportarCardapio({ usuario: currentUser, moduloHabilitado, aoMudarCadastro: recarregarProdutos });
  const idArquivo = useId();
  const { etapa } = conversa;
  const fechar = () => {
    conversa.encerrar();
    onFechar();
  };

  return (
    <div className="cardapio-jarvas" role="dialog" aria-label="Cadastrar o cardápio pelo PDF">
      <header className="cardapio-jarvas__topo">
        <LuSparkles size={18} aria-hidden="true" />
        <h2 className="cardapio-jarvas__titulo">Cadastrar o cardápio pelo PDF</h2>
        <button type="button" className="cardapio-jarvas__fechar" onClick={fechar} aria-label="Fechar">
          <LuX size={18} />
        </button>
      </header>

      <div className="cardapio-jarvas__corpo" aria-live="polite">
        {etapa === "carregando" && <ImportarCardapioFala>Um instante, estou abrindo o seu cardápio.</ImportarCardapioFala>}

        {etapa === "sem-acesso" && <ImportarCardapioFala>{conversa.acesso.mensagem}</ImportarCardapioFala>}

        {etapa === "indisponivel" && <ImportarCardapioFala>{CADASTRO_AINDA_SENDO_LIGADO}</ImportarCardapioFala>}

        {etapa === "inicio" && (
          <>
            <ImportarCardapioFala>Mande o PDF do cardápio. Eu leio, comparo com o que você já tem e cadastro os produtos novos.</ImportarCardapioFala>
            <label htmlFor={idArquivo} className="cardapio-jarvas__botao cardapio-jarvas__botao--principal cardapio-jarvas__enviar">
              <LuFileUp size={18} aria-hidden="true" />
              Escolher o PDF do cardápio
            </label>
            <input
              id={idArquivo}
              className="cardapio-jarvas__arquivo"
              type="file"
              accept=".pdf,application/pdf"
              onChange={(e) => {
                const arquivo = e.target.files?.[0];
                e.target.value = "";
                conversa.escolherArquivo(arquivo);
              }}
            />
            {conversa.avisoArquivo && <p className="cardapio-jarvas__aviso" role="alert">{conversa.avisoArquivo}</p>}

            {conversa.refazerJeito ? (
              <p className="cardapio-jarvas__nota">Nesta importação eu pergunto de novo como você organiza o cardápio.</p>
            ) : rotuloDoMetodo(conversa.metodoSalvo) ? (
              <div className="cardapio-jarvas__cartao">
                <span>Jeito de cadastrar guardado. {rotuloDoMetodo(conversa.metodoSalvo)}</span>
                <button type="button" className="cardapio-jarvas__botao" onClick={conversa.mudarJeito}>Mudar o jeito de cadastrar</button>
              </div>
            ) : null}

            {conversa.ultimaPodeDesfazer && (
              <div className="cardapio-jarvas__cartao">
                <span>
                  A última importação{conversa.ultima.arquivo ? ` (${conversa.ultima.arquivo})` : ""} ainda pode ser desfeita {prazoParaDesfazer(conversa.ultima.desfazer_ate)}.
                </span>
                <button type="button" className="cardapio-jarvas__botao" onClick={() => conversa.pedirDesfazer("inicio")}>
                  Desfazer esta importação
                </button>
              </div>
            )}
          </>
        )}

        {(etapa === "lendo" || etapa === "gravando") && (
          <ImportarCardapioProgresso rotulo={conversa.progresso.rotulo} feito={conversa.progresso.feito} total={conversa.progresso.total} />
        )}
        {etapa === "gravando" && (
          <p className="cardapio-jarvas__nota">Se você fechar agora, o cadastro termina do mesmo jeito, e o Desfazer fica na tela inicial.</p>
        )}

        {etapa === "desfazendo" && (
          <>
            <ImportarCardapioProgresso rotulo="Desfazendo a importação" />
            <p className="cardapio-jarvas__nota">Se você fechar agora, o Desfazer termina do mesmo jeito.</p>
          </>
        )}

        {etapa === "leitura-ruim" && conversa.leituraRuim && (
          <>
            <ImportarCardapioFala>{fraseDaLeitura(conversa.leituraRuim)}</ImportarCardapioFala>
            {conversa.leituraRuim.mensagem && <p className="cardapio-jarvas__aviso" role="alert">{conversa.leituraRuim.mensagem}</p>}
            <div className="cardapio-jarvas__opcoes">
              {!conversa.tentadas.google && (
                <ImportarCardapioOpcao titulo="Tentar a leitura grátis do Google" ajuda="As páginas vão para o Google ler, sem custo e sem usar pergunta do Jarvas." onClick={conversa.lerComGoogle} />
              )}
              {!conversa.tentadas.jarvas && conversa.jarvasCabe && (
                <ImportarCardapioOpcao titulo="Pedir ao Jarvas para ler" ajuda="O Jarvas entende o que ficou confuso. Usa 1 das perguntas de hoje do Jarvas." onClick={conversa.pedirJarvas} />
              )}
              {conversa.leituraRuim.quantos > 0 && (
                <ImportarCardapioOpcao
                  titulo={conversa.leituraRuim.quantos === 1 ? "Seguir com o item que entendi" : `Seguir com os ${conversa.leituraRuim.quantos} itens que entendi`}
                  ajuda="Os outros você cadastra depois, na tela de Produtos."
                  onClick={conversa.seguirComOQueEntendi}
                />
              )}
              <ImportarCardapioOpcao
                titulo="Escolher outro PDF"
                ajuda={conversa.leituraRuim.motivo === "grande-demais" ? "Mande só algumas páginas do cardápio por vez." : undefined}
                onClick={conversa.recomecar}
              />
            </div>
            {!conversa.tentadas.jarvas && !conversa.jarvasCabe && (
              <p className="cardapio-jarvas__nota">A leitura pelo Jarvas aceita PDF de até 6 MB. Para usar, envie só as páginas do cardápio.</p>
            )}
          </>
        )}

        {etapa === "confirmar-jarvas" && (
          <>
            <ImportarCardapioFala>O Jarvas lê o PDF inteiro com inteligência artificial. Isso conta 1 das perguntas de hoje do Jarvas.</ImportarCardapioFala>
            <div className="cardapio-jarvas__acoes">
              <button type="button" className="cardapio-jarvas__botao cardapio-jarvas__botao--principal" onClick={conversa.confirmarJarvas}>
                Confirmar e usar 1 pergunta
              </button>
              <button type="button" className="cardapio-jarvas__botao" onClick={conversa.cancelarJarvas}>Agora não</button>
            </div>
          </>
        )}

        {etapa === "metodo" && conversa.perguntaMetodo?.tipo === "categorias" && (
          <>
            <ImportarCardapioFala>Na primeira importação eu pergunto como você organiza o cardápio. Eu guardo e uso nas próximas.</ImportarCardapioFala>
            <p className="cardapio-jarvas__pergunta">Como você quer as categorias?</p>
            <div className="cardapio-jarvas__opcoes">
              <ImportarCardapioOpcao titulo="Usar as seções do PDF" ajuda="As categorias ficam como no PDF, por exemplo Pizzas e Bebidas." onClick={() => conversa.responderMetodo("secoes")} />
              <ImportarCardapioOpcao titulo="Usar as categorias que já tenho" ajuda="Eu pergunto em qual delas entra cada seção nova do PDF." onClick={() => conversa.responderMetodo("existentes")} />
            </div>
          </>
        )}

        {etapa === "metodo" && conversa.perguntaMetodo?.tipo === "tamanhos" && (
          <>
            <ImportarCardapioFala>Achei produtos em tamanhos, como {conversa.perguntaMetodo.exemplo}. Como você cadastra?</ImportarCardapioFala>
            <div className="cardapio-jarvas__opcoes">
              <ImportarCardapioOpcao
                titulo="Um produto por tamanho"
                ajuda={`${conversa.perguntaMetodo.exemplo} P, ${conversa.perguntaMetodo.exemplo} M e assim por diante, cada um com o seu preço.`}
                onClick={() => conversa.responderMetodo("um_por_tamanho")}
              />
              <ImportarCardapioOpcao
                titulo="Um produto com a escolha do tamanho"
                ajuda={`${conversa.perguntaMetodo.exemplo}, e o caixa escolhe o tamanho na hora. Cada tamanho também fica cadastrado, é assim que o sistema guarda as opções.`}
                onClick={() => conversa.responderMetodo("com_opcoes")}
              />
            </div>
          </>
        )}

        {etapa === "secao" && conversa.secaoDaVez && (
          <>
            <ImportarCardapioFala>A seção {conversa.secaoDaVez.secao} do PDF entra em qual categoria?</ImportarCardapioFala>
            <div className="cardapio-jarvas__categorias">
              {conversa.secaoDaVez.opcoes.map((categoria) => (
                <button key={categoria} type="button" className="cardapio-jarvas__botao" onClick={() => conversa.escolherCategoriaDaSecao(categoria)}>
                  {categoria}
                </button>
              ))}
              <button
                type="button"
                className="cardapio-jarvas__botao cardapio-jarvas__botao--principal"
                onClick={() => conversa.escolherCategoriaDaSecao(conversa.secaoDaVez.secao)}
              >
                Criar a categoria {conversa.secaoDaVez.secao}
              </button>
            </div>
          </>
        )}

        {etapa === "parecidos" && conversa.conversa && conversa.conversa.perguntas[conversa.conversa.atual] && (
          <ImportarCardapioComparacao
            key={conversa.conversa.perguntas[conversa.conversa.atual].id}
            pergunta={conversa.conversa.perguntas[conversa.conversa.atual]}
            posicao={conversa.conversa.atual + 1}
            total={conversa.conversa.perguntas.length}
            faltam={faltamDepois(conversa.conversa)}
            separada={conversa.conversa.separadas.includes(conversa.conversa.perguntas[conversa.conversa.atual].id)}
            aoResponder={conversa.responderParecido}
          />
        )}

        {etapa === "resumo" && conversa.resumo && (
          <ImportarCardapioResumo
            resumo={conversa.resumo}
            prazo={prazoParaDesfazer(conversa.resumo.desfazerAte)}
            podeDesfazer={conversa.resumoPodeDesfazer}
            aoDesfazer={() => conversa.pedirDesfazer("resumo")}
            aoConcluir={fechar}
          />
        )}

        {etapa === "nada-a-fazer" && conversa.resumo && (
          <>
            <ImportarCardapioFala>{fraseDoResumo(conversa.resumo)}</ImportarCardapioFala>
            <div className="cardapio-jarvas__acoes">
              <button type="button" className="cardapio-jarvas__botao cardapio-jarvas__botao--principal" onClick={fechar}>Concluir</button>
              <button type="button" className="cardapio-jarvas__botao" onClick={conversa.recomecar}>Mandar outro PDF</button>
            </div>
          </>
        )}

        {etapa === "confirmar-desfazer" && conversa.aDesfazer && (
          <>
            <ImportarCardapioFala>{fraseDaConfirmacaoDoDesfazer(conversa.aDesfazer)}</ImportarCardapioFala>
            <div className="cardapio-jarvas__acoes">
              <button type="button" className="cardapio-jarvas__botao cardapio-jarvas__botao--perigo" onClick={conversa.confirmarDesfazer}>Sim, desfazer</button>
              <button type="button" className="cardapio-jarvas__botao" onClick={conversa.cancelarDesfazer}>Não, manter</button>
            </div>
          </>
        )}

        {etapa === "desfeita" && conversa.desfeita && (
          <>
            <ImportarCardapioFala>{fraseDoDesfazer(conversa.desfeita)}</ImportarCardapioFala>
            <div className="cardapio-jarvas__acoes">
              <button type="button" className="cardapio-jarvas__botao cardapio-jarvas__botao--principal" onClick={fechar}>Concluir</button>
              <button type="button" className="cardapio-jarvas__botao" onClick={conversa.recomecar}>Mandar outro PDF</button>
            </div>
          </>
        )}

        {etapa === "erro" && (
          <>
            <p className="cardapio-jarvas__aviso" role="alert">{conversa.erro}</p>
            <div className="cardapio-jarvas__acoes">
              {conversa.podeRepetir && (
                <button type="button" className="cardapio-jarvas__botao cardapio-jarvas__botao--principal" onClick={conversa.tentarDeNovo}>Tentar de novo</button>
              )}
              <button type="button" className="cardapio-jarvas__botao" onClick={conversa.recomecar}>Voltar ao começo</button>
            </div>
          </>
        )}

        {conversa.avisoMetodo && etapa !== "inicio" && <p className="cardapio-jarvas__nota">{conversa.avisoMetodo}</p>}
      </div>
    </div>
  );
}

