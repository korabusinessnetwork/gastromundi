import { useEffect, useId, useImperativeHandle, useRef, useState } from "react";
import { LuArrowLeft, LuArrowLeftRight, LuLoaderCircle, LuLock, LuMinus, LuPlus, LuRefreshCw, LuSearch, LuX } from "react-icons/lu";
import { fmtComanda, fmtDinheiro } from "@/pages/mobile/fmt";
import { rotuloNaFrase } from "@/features/comandas/regras/rotuloComanda";
import { RECUSAS_DA_SENHA } from "@/features/comandas/regras/cancelamentoNaComanda";
import {
  LETRAS_DA_COMANDA_NOVA, TRANSFERENCIA_SEM_CONFIRMACAO, destinosPossiveis, escolhidos, linhasParaTransferir, mudarQuanto,
  nomeDaComandaNova, pedidosDaTransferencia, textoDeQuantos, textoDoQueNaoFoi,
} from "@/features/comandas/regras/transferirItens";
import { novoUuid } from "@/lib/uuid";
import DetalhesNaComanda from "./DetalhesNaComanda";
import SenhaDaGerencia from "./SenhaDaGerencia";
import "./TransferirItensSheet.css";

/**
 * TransferirItensSheet, passar itens já lançados de uma comanda para outra pelo celular (rodada 342).
 *
 * Intuitivo porque é uma pergunta por vez: o que vai, para onde, e a conferência com a senha. O botão de
 * baixo diz sempre o que falta ("Escolha os itens", "Digite a senha") ou o que vai acontecer ("Transferir 2
 * itens"), e a última tela repete de onde, para onde e o quê antes de qualquer coisa mudar.
 *
 * Só monta aberta, então cada abertura começa do zero, com uma chave nova (`chave`). A chave é a mesma em
 * toda nova tentativa, também na janela seguinte (`chaveDeAntes`): se a resposta se perdeu no caminho, o
 * banco reconhece e não transfere duas vezes.
 *
 * `tentativa` é a transferência desta comanda que ainda não teve resposta, guardada pela tela
 * (`useTentativasDeTransferencia`), e não aqui: dá para sair da janela a qualquer hora. Enquanto ela existe,
 * a janela mostra o que foi mandado e só deixa conferir, ou conferir depois.
 *
 * `onTransferir(mandado)` e `onConferir()` devolvem o contrato de `useAcoesDeTransferencia`. Quem fecha a
 * janela e dá o aviso do que aconteceu é a tela; aqui se mostra a recusa. `conferirSozinha` é a ref por onde a
 * tela manda conferir sem toque, quando a internet volta.
 *
 * `recusa` é a que chegou para esta comanda enquanto a pessoa reabria a janela: `{ error, mandado }`, ou null. Quem
 * mandou foi a janela anterior, que já não está aqui. Esta mostra o motivo e volta para a conferência com o que tinha
 * sido escolhido, como se nunca tivesse fechado. Ao contrário, a que já fechou não mexe em mais nada na tela: a resposta
 * dela é da tela contar, com o número da comanda (ajuste 3).
 *
 * A senha sai do campo em toda resposta e em todo passo para trás: o gerente digita, e o celular volta
 * para a mão do garçom.
 */

const PASSOS = { itens: 1, destino: 2, confirmar: 3 };
/** As recusas da comanda de destino: volta para a lista, sem perder os itens. */
const DO_DESTINO = ["destino_fechado", "em_uso", "ja_existe"];

function Linha({ linha, vai, onMudar }) {
  const { item, tem } = linha;
  return (
    <li className={vai > 0 ? "transferir-itens__item transferir-itens__item--vai" : "transferir-itens__item"}>
      <button
        type="button"
        className="transferir-itens__item-todos"
        onClick={() => onMudar(vai >= tem ? 0 : tem)}
        aria-label={vai >= tem ? `Não levar: ${item.name}` : `Levar todos: ${item.name}`}
        aria-pressed={vai >= tem}
      >
        <span className="transferir-itens__item-nome">{item.name}</span>
        <DetalhesNaComanda item={item} />
        <span className="transferir-itens__item-tem">{String(tem).replace(".", ",")} na comanda · {fmtDinheiro(item.price * tem)}</span>
      </button>
      <div className="transferir-itens__quanto">
        <button type="button" className="transferir-itens__passo" onClick={() => onMudar(mudarQuanto(linha, vai, -1))} disabled={vai <= 0} aria-label={`Levar menos um ${item.name}`}>
          <LuMinus aria-hidden="true" />
        </button>
        <span className="transferir-itens__numero" aria-live="polite">{String(vai).replace(".", ",")}</span>
        <button type="button" className="transferir-itens__passo" onClick={() => onMudar(mudarQuanto(linha, vai, 1))} disabled={vai >= tem} aria-label={`Levar mais um ${item.name}`}>
          <LuPlus aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}

function Destino({ comanda, emUso, quemUsa, onEscolher }) {
  const { mesa, garcom, total } = comanda;
  return (
    <button type="button" className="transferir-itens__destino" onClick={onEscolher} disabled={emUso}>
      <span className="transferir-itens__destino-nome">{fmtComanda(comanda.comanda)}</span>
      {emUso ? (
        <span className="transferir-itens__destino-uso"><LuLock aria-hidden="true" /> Em uso por {quemUsa}</span>
      ) : (
        <span className="transferir-itens__destino-meta">{[mesa ? `Mesa ${mesa}` : "", garcom].filter(Boolean).join(" · ")}</span>
      )}
      <span className="transferir-itens__destino-total">{fmtDinheiro(total)}</span>
    </button>
  );
}

/** O que muda de comanda, de onde e para onde: a conferência antes de transferir, e o que se está esperando. */
function Resumo({ de, para, nova, vao }) {
  return (
    <div className="transferir-itens__resumo">
      <p className="transferir-itens__de-para">
        Da {rotuloNaFrase(de)} para a {rotuloNaFrase(para)}{nova ? ", que vai ser aberta agora" : ""}
      </p>
      <ul className="transferir-itens__vao">
        {vao.map(({ chave: qual, item, vai }) => (
          <li key={qual}>
            <span>{String(vai).replace(".", ",")}× {item.name}</span>
            <DetalhesNaComanda item={item} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function TransferirItensSheet({
  order, abertas, precisaDaSenha, semInternet, temNoCarrinho, emUsoPorOutro, nomeDeQuemUsa, chaveDeAntes, tentativa, recusa = null, onTransferir, onConferir,
  conferirSozinha, onFecharComAviso, onFechar,
}) {
  const aberta = useRef(true);
  useEffect(() => { aberta.current = true; return () => { aberta.current = false; }; }, []);
  const idDaBusca = useId();
  const [chave] = useState(() => chaveDeAntes ?? novoUuid());
  const [passo, setPasso] = useState("itens");
  const [quanto, setQuanto] = useState({});
  const [busca, setBusca] = useState("");
  const [destino, setDestino] = useState(null); // { id, comanda } | { nome }
  const [pedeSenha, setPedeSenha] = useState(precisaDaSenha);
  const [senha, setSenha] = useState("");
  const [senhaErro, setSenhaErro] = useState("");
  const [aviso, setAviso] = useState("");
  const enviando = tentativa?.situacao === "no_caminho";
  // Transferindo é a tentativa que saiu desta janela agora: a tela da conferência fica como está, com o botão
  // girando. A que se perdeu, e a que a janela encontra ao abrir, só se confere.
  const [transferindo, setTransferindo] = useState(false);
  const esperando = tentativa !== null && !(transferindo && enviando);

  const linhas = linhasParaTransferir(order.items);
  const vao = escolhidos(linhas, quanto);
  const quantos = textoDeQuantos(vao);
  const vaiDe = (linha) => vao.find((v) => v.chave === linha.chave)?.vai ?? 0;
  const tudo = linhas.length > 0 && linhas.every((linha) => vaiDe(linha) >= linha.tem);

  const nova = nomeDaComandaNova(busca, abertas);
  const destinos = destinosPossiveis(abertas, order.id, busca);
  const eAPropria = busca.trim() !== "" && busca.trim() === String(order.comanda ?? "").trim();
  const nomeDoDestino = destino?.comanda ?? destino?.nome;

  const irPara = (proximo) => { setAviso(""); setSenha(""); setSenhaErro(""); setPasso(proximo); };
  const escolherDestino = (qual) => { setDestino(qual); irPara("confirmar"); };
  const voltar = () => irPara(passo === "confirmar" ? "destino" : "itens");

  const mostrarRecusa = (error) => {
    if (error.code === "sem_confirmacao") return;
    if (error.code === "senha_necessaria" || RECUSAS_DA_SENHA.includes(error.code)) { setPedeSenha(true); setSenhaErro(error.message); return; }
    if (error.code === "comanda_fechada") { onFecharComAviso(error.message); return; }
    if (error.code === "item_mudou") { setQuanto({}); setPasso("itens"); }
    if (DO_DESTINO.includes(error.code)) { setDestino(null); setBusca(""); setPasso("destino"); }
    setAviso(error.message);
  };

  // O mesmo caminho para transferir e para conferir: a resposta é a mesma. O que vai no aviso do fim é o do
  // toque (`mandado`), porque a comanda da tela já pode ter mudado quando a resposta chega.
  const mandar = async (acao) => {
    if (enviando) return;
    setAviso("");
    setSenhaErro("");
    const resultado = await acao();
    if (!aberta.current) return;
    setTransferindo(false);
    setSenha("");
    if (resultado?.error) mostrarRecusa(resultado.error);
  };
  useImperativeHandle(conferirSozinha, () => () => mandar(onConferir));

  // A recusa do que a janela anterior mandou: ela aparece aqui, por cima do que tinha sido escolhido.
  const erroDeAntes = recusa?.error;
  useEffect(() => {
    if (!erroDeAntes) return;
    // Sem comanda não há o que mostrar aqui. O aviso da tela já diz qual é, e a frase da janela não diz.
    if (erroDeAntes.code === "comanda_fechada") { onFechar(); return; }
    const { pedido, paraOnde, vao: iam } = recusa.mandado;
    setQuanto(Object.fromEntries(iam.map((l) => [l.chave, l.vai])));
    setDestino(pedido.destino.id ? { id: pedido.destino.id, comanda: paraOnde } : { nome: paraOnde });
    setPasso("confirmar");
    // A da senha sai no campo dela, e o alto diz o que aconteceu com os itens; as outras, inteiras no alto.
    mostrarRecusa(erroDeAntes);
    setAviso(RECUSAS_DA_SENHA.includes(erroDeAntes.code)
      ? `Os itens da ${rotuloNaFrase(order.comanda)} não foram transferidos, e nada mudou.`
      : textoDoQueNaoFoi(order.comanda, erroDeAntes));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- uma vez por recusa que chega: o resto é o do desenho em que ela chegou
  }, [erroDeAntes]);

  const transferir = () => {
    setTransferindo(true);
    mandar(() => onTransferir({
      pedido: {
        itens: pedidosDaTransferencia(order.items, vao),
        destino: destino.id ? { id: destino.id } : { nome: destino.nome },
        senha: pedeSenha ? senha : null,
        chave,
      },
      quantos,
      paraOnde: nomeDoDestino,
      vao,
    }));
  };

  const faltaASenha = pedeSenha && senha.length === 0;
  const oQueFalta = semInternet ? "Sem internet" : vao.length === 0 ? "Escolha os itens" : faltaASenha ? "Digite a senha" : "";

  return (
    <div className="transferir-itens">
      <button type="button" className="transferir-itens__fundo" onClick={onFechar} aria-label="Fechar a transferência" tabIndex={-1} />
      <div className="transferir-itens__painel" role="dialog" aria-modal="true" aria-label="Transferir itens">
        <header className="transferir-itens__cabecalho">
          {passo !== "itens" && !esperando ? (
            <button type="button" className="transferir-itens__icone" onClick={voltar} disabled={enviando} aria-label="Voltar">
              <LuArrowLeft aria-hidden="true" />
            </button>
          ) : null}
          <div className="transferir-itens__titulos">
            <h3 className="transferir-itens__titulo">Transferir itens</h3>
            <span className="transferir-itens__passos">Da {rotuloNaFrase(order.comanda)}{esperando ? "" : ` · passo ${PASSOS[passo]} de 3`}</span>
          </div>
          <button type="button" className="transferir-itens__icone" onClick={onFechar} aria-label="Fechar">
            <LuX aria-hidden="true" />
          </button>
        </header>

        {esperando || aviso ? <p className="transferir-itens__aviso" role="alert">{esperando ? TRANSFERENCIA_SEM_CONFIRMACAO : aviso}</p> : null}

        {esperando ? (
          <>
            <div className="transferir-itens__corpo">
              <Resumo de={order.comanda} para={tentativa.paraOnde} vao={tentativa.vao} />
            </div>
            <footer className="transferir-itens__rodape">
              <button type="button" className="transferir-itens__principal" onClick={() => mandar(onConferir)} disabled={enviando || semInternet}>
                {enviando ? <LuLoaderCircle className="transferir-itens__girando" aria-hidden="true" /> : <LuRefreshCw aria-hidden="true" />}
                {enviando ? "Conferindo…" : semInternet ? "Sem internet" : "Conferir as comandas"}
              </button>
              {/* Sem internet é a única saída que serve, e a mais visível. */}
              <button type="button" className={semInternet ? "transferir-itens__depois transferir-itens__depois--unica" : "transferir-itens__depois"} onClick={onFechar}>
                Conferir depois
              </button>
            </footer>
          </>
        ) : null}

        {!esperando && passo === "itens" ? (
          <>
            <div className="transferir-itens__corpo">
              <div className="transferir-itens__pergunta">
                <p>O que vai mudar de comanda?</p>
                {linhas.length > 1 ? (
                  <button type="button" className="transferir-itens__tudo" onClick={() => setQuanto(tudo ? {} : Object.fromEntries(linhas.map((l) => [l.chave, l.tem])))}>
                    {tudo ? "Não levar nada" : "Levar tudo"}
                  </button>
                ) : null}
              </div>
              {temNoCarrinho ? <p className="transferir-itens__dica">O que está no carrinho ainda não foi lançado, e não vai junto.</p> : null}
              <ul className="transferir-itens__lista">
                {linhas.map((linha) => (
                  <Linha key={linha.chave} linha={linha} vai={vaiDe(linha)} onMudar={(vai) => setQuanto((q) => ({ ...q, [linha.chave]: vai }))} />
                ))}
              </ul>
            </div>
            <footer className="transferir-itens__rodape">
              <button type="button" className="transferir-itens__principal" onClick={() => irPara(destino ? "confirmar" : "destino")} disabled={vao.length === 0}>
                {vao.length === 0 ? "Escolha os itens" : `Continuar com ${quantos}`}
              </button>
            </footer>
          </>
        ) : null}

        {!esperando && passo === "destino" ? (
          <div className="transferir-itens__corpo">
            <p className="transferir-itens__pergunta">{quantos === "1 item" ? "Para onde vai o item?" : `Para onde vão os ${quantos}?`}</p>
            <label className="transferir-itens__rotulo" htmlFor={idDaBusca}>Número ou nome da comanda</label>
            <div className="transferir-itens__busca">
              <LuSearch aria-hidden="true" />
              <input id={idDaBusca} type="text" inputMode="search" maxLength={LETRAS_DA_COMANDA_NOVA} placeholder="Ex: 12" value={busca} onChange={(e) => setBusca(e.target.value)} autoComplete="off" />
            </div>
            {busca.trim() ? null : <p className="transferir-itens__dica">Para abrir uma comanda nova, digite o número dela.</p>}
            {eAPropria ? <p className="transferir-itens__dica">Os itens já estão na {rotuloNaFrase(order.comanda)}. Escolha outra.</p> : null}
            {nova ? (
              <button type="button" className="transferir-itens__destino transferir-itens__destino--nova" onClick={() => escolherDestino({ nome: nova })} aria-label={`Abrir a ${rotuloNaFrase(nova)}`}>
                <span className="transferir-itens__destino-nome">{fmtComanda(nova)}</span>
                <span className="transferir-itens__destino-meta">{/^\d+$/.test(nova) ? "Abrir comanda nova com este número" : "Abrir comanda nova com este nome"}</span>
                <LuPlus className="transferir-itens__destino-total" aria-hidden="true" />
              </button>
            ) : null}
            {destinos.length > 0 ? (
              <div className="transferir-itens__destinos">
                {destinos.map((o) => (
                  <Destino key={o.id} comanda={o} emUso={emUsoPorOutro(o)} quemUsa={nomeDeQuemUsa(o)} onEscolher={() => escolherDestino({ id: o.id, comanda: o.comanda })} />
                ))}
              </div>
            ) : (
              busca.trim() ? null : <p className="transferir-itens__dica">Nenhuma outra comanda aberta.</p>
            )}
          </div>
        ) : null}

        {!esperando && passo === "confirmar" ? (
          <>
            <div className="transferir-itens__corpo">
              <Resumo de={order.comanda} para={nomeDoDestino} nova={!destino?.id} vao={enviando ? tentativa.vao : vao} />
            </div>
            <footer className="transferir-itens__rodape">
              {/* No rodapé, e não na lista que rola: com muitos itens, o campo e a recusa da senha ficavam fora da tela. */}
              {pedeSenha ? (
                <div className="transferir-itens__senha">
                  <p className="transferir-itens__autoriza">Só administrador ou gerente autoriza.</p>
                  <SenhaDaGerencia id="transferir-senha" senha={senha} onSenha={(valor) => { setSenha(valor); setSenhaErro(""); setAviso(""); }} erro={senhaErro} />
                </div>
              ) : null}
              <button type="button" className="transferir-itens__principal" onClick={transferir} disabled={enviando || oQueFalta !== ""}>
                {enviando ? <LuLoaderCircle className="transferir-itens__girando" aria-hidden="true" /> : <LuArrowLeftRight aria-hidden="true" />}
                {enviando ? "Transferindo…" : oQueFalta || `Transferir ${quantos}`}
              </button>
            </footer>
          </>
        ) : null}
      </div>
    </div>
  );
}
