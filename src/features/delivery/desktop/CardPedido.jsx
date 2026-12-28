import { useState, useEffect, useMemo, useRef } from "react";
import { LuX, LuClipboardList, LuMapPin, LuPhone, LuMessageCircle, LuChevronRight, LuChevronDown, LuBanknote, LuBike, LuCheck } from "react-icons/lu";
import { mudarEntregadorDoPedido, pedidoTemEntregador } from "@/features/delivery/regras/acessoAoDelivery";
import { rotuloAcao, ehTerminal, podeCancelar, resumoEndereco, formatarTelefone, resumoPagamento, tempoDecorrido, carregarItensPedido, STATUS_CANCELADO, linkWhatsAppDoPedido, textoDasEscolhas } from "@/features/delivery/dados/deliveryPedidos";
import {
  formatarReais
} from "@/features/delivery/deliveryAdmin";
import { baseCorStatus, cssCor } from "./corStatus";
import { sanitizarValorEntrega, valorPadraoParaPedido } from "@/features/delivery/dados/entregadores";
import BotaoReimprimirPedido from "@/features/delivery/desktop/BotaoReimprimirPedido";
import ComecarPreparo from "@/features/delivery/componentes/ComecarPreparo";
import HorarioAgendado from "@/features/delivery/componentes/HorarioAgendado";
import { STATUS_AGENDADO, diaEHoraDoPedido, situacaoDoAgendado, textoDoHorario } from "@/features/delivery/regras/agendamento";
import { hojeLocalISO } from "@/utils/datas";

// Sem a regra (cartão montado sozinho), ninguém mexe: só a leitura.
const SO_LEITURA = Object.freeze({ avancar: false, cancelar: false, atribuirEntregador: false, cadastrarEntregadores: false });

export default function CardPedido({
  pedido,
  // O que este login pode no pedido, pela regra única do delivery
  // (regras/acessoAoDelivery.js, rodada 291), a mesma do celular.
  acesso = SO_LEITURA,
  // Quem o banco deixa começar o pedido agendado (rodada 300 da main).
  podeComecar = false,
  ehAddon: _ehAddon,
  entregadores = [],
  entregadoresAtivos: ativos = [],
  loja = {},
  onAvancar,
  onCancelar,
  onAtribuirEntregador,
  operador,
  onComecou,
  onErroAoComecar,
  destacado = false,
}) {
  // O aviso de pedido novo leva até este cartão: ele rola para a vista e fica
  // destacado por uns segundos (AbaPedidos decide quanto).
  const cartaoRef = useRef(null);
  useEffect(() => {
    if (destacado) cartaoRef.current?.scrollIntoView?.({ behavior: "smooth", block: "center" });
  }, [destacado]);
  const [aberto, setAberto] = useState(false);
  const [itens, setItens] = useState(null); // null = ainda não buscou
  const [carregandoItens, setCarregandoItens] = useState(false);
  // D-18: falha de leitura não pode virar "Sem itens detalhados".
  const [erroItens, setErroItens] = useState(false);
  const [confirmarCancelar, setConfirmarCancelar] = useState(false);

  const base = baseCorStatus(pedido.status);
  // A retirada tem os botões dela: "Pronto para retirar" e "Confirmar retirada".
  const acao = rotuloAcao(pedido.status, pedido.tipo_entrega);
  const endereco = resumoEndereco(pedido);
  // ── Entregador atribuído a este pedido ──────────────────────────
  const cancelado = pedido.status === STATUS_CANCELADO;
  // O agendado (rodada 300 da main) ainda não começou: não tem via para
  // reimprimir nem entregador para escolher, e o botão dele é o de começar.
  const agendado = pedido.status === STATUS_AGENDADO;
  const atrasado = agendado && situacaoDoAgendado(pedido).etapa === "atrasado";
  const marcado = agendado || ehTerminal(pedido.status) ? "" : textoDoHorario(diaEHoraDoPedido(pedido), hojeLocalISO());
  // A retirada não tem entregador nem corrida (rodada 298): nem o seletor nem
  // o entregador que um dado antigo tenha gravado.
  const temEntregador = pedidoTemEntregador(pedido);
  const atribuidoId = temEntregador && pedido.entregador_id ? String(pedido.entregador_id) : "";
  // O caixa troca quem leva enquanto o pedido anda; no pedido entregue ou com a
  // corrida paga, só a gerência (integração da rodada 291).
  const mudaEntregador = mudarEntregadorDoPedido(acesso, pedido);
  const entregadorAtual = atribuidoId
    ? entregadores.find((e) => String(e.id) === atribuidoId) || null
    : null;
  const nomeAtual = entregadorAtual?.nome || (atribuidoId ? "Entregador removido" : "");

  // O botão é um só; quem escolhe o texto é o ESTADO do pedido (confirmação
  // enquanto está em preparo, "saiu para entrega" depois). Operador não
  // devia ter de escolher qual mensagem mandar — ele já sabe onde o pedido
  // está, e a tela também.
  //
  // Os itens só entram depois que o cartão foi aberto (é quando eles são
  // buscados). Fechado, a mensagem sai sem a lista em vez de não sair.
  const zap = linkWhatsAppDoPedido(
    pedido,
    { ...loja, entregador: nomeAtual || undefined },
    itens ?? [],
  );

  // Opções do seletor: os ativos + o já atribuído (mesmo se desativado depois),
  // pra não sumir com quem está tocando este pedido.
  const opcoes = useMemo(() => {
    const lista = [...ativos];
    if (atribuidoId && !lista.some((e) => String(e.id) === atribuidoId)) {
      lista.push(entregadorAtual || { id: atribuidoId, nome: nomeAtual });
    }
    return lista;
  }, [ativos, atribuidoId, entregadorAtual, nomeAtual]);

  // Valor da corrida (fotografado). Campo editável espelha o salvo e
  // ressincroniza quando a fonte muda (troca de entregador / realtime).
  const valorSalvo = sanitizarValorEntrega(pedido.valor_entregador);
  const [valorTxt, setValorTxt] = useState(valorSalvo ? String(valorSalvo) : "");
  useEffect(() => {
    setValorTxt(valorSalvo ? String(valorSalvo) : "");
  }, [atribuidoId, valorSalvo]);
  const valorMudou = !!atribuidoId && sanitizarValorEntrega(valorTxt) !== valorSalvo;

  const escolherEntregador = (id) => {
    if (!onAtribuirEntregador) return;
    if (!id) return onAtribuirEntregador(pedido, null);
    const ent = entregadores.find((e) => String(e.id) === String(id));
    onAtribuirEntregador(pedido, id, valorPadraoParaPedido(ent));
  };

  const salvarValor = () => {
    if (!onAtribuirEntregador || !atribuidoId) return;
    onAtribuirEntregador(pedido, atribuidoId, sanitizarValorEntrega(valorTxt));
  };

  const lerItens = async () => {
    setCarregandoItens(true);
    setErroItens(false);
    const { data, error } = await carregarItensPedido(pedido.id);
    if (error) setErroItens(true);
    else setItens(Array.isArray(data) ? data : []);
    setCarregandoItens(false);
  };

  const toggleItens = async () => {
    const proximo = !aberto;
    setAberto(proximo);
    if (proximo && itens === null && !carregandoItens) await lerItens();
  };

  return (
    <div ref={cartaoRef} className={`delivery-view__pedido${destacado ? " delivery-view__pedido--destacado" : ""}${atrasado ? " delivery-view__pedido--atrasado" : ""}`}>
      {/* Cabeçalho: número + tempo */}
      <div className="delivery-view__pedido-topo">
        <span className="delivery-view__pedido-num">
          <LuClipboardList size={14} color={cssCor(base)} /> {pedido.numero}
        </span>
        {/* No agendado, há quanto tempo ele foi feito não diz nada: o que conta é
            para quando é, logo abaixo. */}
        {!agendado && (
          <span className="delivery-view__pedido-tempo">
            {tempoDecorrido(pedido.created_at)}
          </span>
        )}
      </div>

      {agendado && <HorarioAgendado pedido={pedido} />}
      {marcado && <div className="delivery-view__pedido-marcado">Marcado para {marcado}</div>}

      {/* Cliente */}
      <div className="delivery-view__pedido-cliente">
        {pedido.cliente_nome || "Cliente"}
        {/* Sem esta etiqueta o pedido de retirada era idêntico a um de
            entrega, com o endereço da PRÓPRIA loja no lugar do endereço do
            cliente — e alguém sairia para entregar no balcão de onde saiu. */}
        {pedido.tipo_entrega === "retirada" && (
          <span className="delivery-view__pedido-retirada">Retirada</span>
        )}
      </div>

      {/* Telefone → WhatsApp (só toque; número é do cliente) */}
      {pedido.cliente_telefone && (
        <div className="delivery-view__pedido-linha">
          <LuPhone size={13} /> {formatarTelefone(pedido.cliente_telefone)}
          {zap && (
            <a
              href={zap}
              target="_blank"
              rel="noopener noreferrer"
              className="delivery-view__zap"
              title="Falar com o cliente no WhatsApp"
            >
              <LuMessageCircle size={13} /> WhatsApp
            </a>
          )}
        </div>
      )}

      {/* Endereço */}
      {endereco && (
        <div className="delivery-view__pedido-linha">
          <LuMapPin size={13} /> {endereco}
        </div>
      )}

      {/* Pagamento */}
      <div className="delivery-view__pedido-linha">
        <LuBanknote size={13} /> {resumoPagamento(pedido)}
      </div>

      {/* Itens (sob demanda) + reimpressão da via.
          A via sai sozinha quando o pedido chega, mas a impressora fica sem
          papel, alguém joga o papel fora, a bancada precisa de outra cópia.
          Antes a única saída era achar a comanda na tela da Cozinha — e ela
          nem aparece mais nas comandas do PDV. */}
      <div className="delivery-view__pedido-acoes-linha">
        <button onClick={toggleItens} className="delivery-view__pedido-itens-toggle">
          {aberto ? <LuChevronDown size={14} /> : <LuChevronRight size={14} />}
          {aberto ? "Ocultar itens" : "Ver itens"}
        </button>
        {!agendado && <BotaoReimprimirPedido pedido={pedido} />}
      </div>
      {aberto && (
        <div className="delivery-view__pedido-itens">
          {carregandoItens ? (
            <div className="delivery-view__pedido-itens-aviso">Carregando itens…</div>
          ) : erroItens ? (
            <div className="delivery-view__pedido-itens-aviso" role="alert">
              Não deu para carregar os itens.{" "}
              <button type="button" className="delivery-view__pedido-itens-repetir" onClick={lerItens}>Tentar de novo</button>
            </div>
          ) : itens && itens.length > 0 ? (
            itens.map((it) => {
              // As escolhas vêm escritas pelo servidor; pedido antigo sem
              // elas mostra só o item, nunca o código cru das opções.
              const escolhas = textoDasEscolhas(it);
              return (
                <div key={it.id} className="delivery-view__pedido-item">
                  <span>{it.qtd}× {it.nome}</span>
                  {it.obs && <span className="delivery-view__pedido-item-obs">, {it.obs}</span>}
                  {escolhas && <span className="delivery-view__pedido-item-escolhas">{escolhas}</span>}
                </div>
              );
            })
          ) : (
            <div className="delivery-view__pedido-itens-aviso">Sem itens detalhados.</div>
          )}
        </div>
      )}

      {/* Total */}
      <div className="delivery-view__pedido-total">
        Total <strong>{formatarReais(pedido.total)}</strong>
      </div>

      {/* Entregador — quem leva o pedido (atribuição + valor da corrida).
          Oculto em pedido cancelado, no agendado, que ainda não começou, e na
          retirada, que o cliente busca no balcão (rodada 298). Quem anda com o
          pedido (caixa, gerente e administrador) escolhe e ajusta o valor
          enquanto ele anda; no entregue ou com a corrida paga, só a gerência
          (mudarEntregadorDoPedido). Os demais veem só quem está com o pedido. */}
      {!cancelado && !agendado && temEntregador && (
        <div className="delivery-view__pedido-entregador">
          <span className="delivery-view__pedido-entregador-rotulo">
            <LuBike size={13} /> Entregador
          </span>

          {mudaEntregador && onAtribuirEntregador ? (
            opcoes.length === 0 ? (
              <span className="delivery-view__entregador-vazio">
                {/* O cadastro é da gerência com a configuração do delivery;
                    o caixa não tem essa aba. */}
                {acesso.cadastrarEntregadores
                  ? "Cadastre entregadores na aba “Entregadores”."
                  : "Nenhum entregador cadastrado. Peça a um gerente para cadastrar."}
              </span>
            ) : (
              <select
                className="delivery-view__entregador-select"
                value={atribuidoId}
                onChange={(e) => escolherEntregador(e.target.value)}
                title="Escolha quem vai levar este pedido"
              >
                <option value="">Sem entregador</option>
                {opcoes.map((e) => (
                  <option key={e.id} value={e.id}>{e.nome}</option>
                ))}
              </select>
            )
          ) : (
            <span className="delivery-view__entregador-nome">
              {nomeAtual || "Sem entregador"}
            </span>
          )}

          {mudaEntregador && atribuidoId && (
            <div className="delivery-view__entregador-valor">
              <span className="delivery-view__entregador-valor-cifrao">R$</span>
              <input
                type="text"
                inputMode="decimal"
                className="delivery-view__entregador-valor-input"
                value={valorTxt}
                onChange={(e) => setValorTxt(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && valorMudou) salvarValor(); }}
                title="Quanto pagar ao entregador por esta corrida"
                aria-label="Valor desta corrida"
              />
              <span className="delivery-view__entregador-valor-legenda">por esta entrega</span>
              {valorMudou && (
                <button aria-label="Salvar o valor desta corrida"
                  type="button"
                  className="delivery-view__btn delivery-view__btn--sm delivery-view__entregador-valor-salvar"
                  onClick={salvarValor}
                  title="Salvar o valor desta corrida"
                >
                  <LuCheck size={13} />
                </button>
              )}
            </div>
          )}

          {!mudaEntregador && atribuidoId && valorSalvo > 0 && (
            <span className="delivery-view__entregador-valor-ro">
              {formatarReais(valorSalvo)}
            </span>
          )}
        </div>
      )}

      {/* Ações: caixa, gerente e administrador andam com o pedido; cancelar
          é da gerência (regras/acessoAoDelivery.js). O agendado não tem
          comanda até alguém começar, e começa quem o banco deixa. */}
      {(acesso.avancar || acesso.cancelar || (agendado && podeComecar)) && !ehTerminal(pedido.status) && (
        <div className="delivery-view__pedido-acoes">
          {agendado && podeComecar && !confirmarCancelar && (
            <ComecarPreparo pedido={pedido} operador={operador} podeCancelar={acesso.cancelar} onComecou={onComecou} onErro={onErroAoComecar} />
          )}
          {acesso.avancar && acao && (
            <button
              onClick={onAvancar}
              className="delivery-view__btn delivery-view__btn--sm delivery-view__pedido-avancar"
            >
              {acao}
            </button>
          )}
          {acesso.cancelar && podeCancelar(pedido.status) && (
            confirmarCancelar ? (
              // A confirmação ocupa uma linha própria, com os dois botões
              // dividindo a largura: ao lado do "Aceitar e preparar" os três
              // não cabiam no cartão e o "Voltar" vazava pela borda (rodada
              // 298, reteste do QA).
              <div className="delivery-view__pedido-confirmar" role="group" aria-label="Cancelar este pedido?">
                <button
                  onClick={onCancelar}
                  className="delivery-view__btn delivery-view__btn--sm delivery-view__pedido-cancelar-confirma"
                >
                  Cancelar mesmo
                </button>
                <button
                  onClick={() => setConfirmarCancelar(false)}
                  className="delivery-view__btn delivery-view__btn--sm delivery-view__pedido-voltar"
                >
                  Voltar
                </button>
              </div>
            ) : (
              <button aria-label="Cancelar este pedido"
                onClick={() => setConfirmarCancelar(true)}
                className="delivery-view__btn delivery-view__btn--sm delivery-view__pedido-cancelar"
                title="Cancelar este pedido"
              >
                <LuX size={13} />
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
}
