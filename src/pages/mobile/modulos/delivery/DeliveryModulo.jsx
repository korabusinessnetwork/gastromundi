import { useEffect, useMemo, useState } from "react";
import {
  LuArrowLeft,
  LuBellRing,
  LuBike,
  LuChevronDown,
  LuChevronRight,
  LuCircleCheck,
  LuClock,
  LuMessageCircle,
  LuRefreshCw,
  LuTruck,
  LuX,
} from "react-icons/lu";
import { useSessao } from "@/context/AppContext";
import {
  STATUS_FLUXO,
  cancelarPedido,
  ehRetirada,
  carregarItensPedido,
  formatarReais,
  linkWhatsAppDoPedido,
  mensagemFalhaNaTroca,
  mensagemFalhaNaVenda,
  podeCancelar,
  proximoStatus,
  resumoEndereco,
  resumoPagamento,
  rotuloAcao,
  statusCor,
  statusLabel,
  tempoDecorrido,
  textoDasEscolhas,
} from "@/features/delivery/dados/deliveryPedidos";
import { carregarConfigDelivery } from "@/features/delivery/dados/admin";
import { listarEntregadores } from "@/features/delivery/dados/entregadores";
import { usePedidosDelivery } from "@/features/delivery/hooks/usePedidosDelivery";
import { useAvancarPedidoDelivery } from "@/features/delivery/hooks/useAvancarPedidoDelivery";
import { useComecoSemResposta } from "@/features/delivery/hooks/useComecoSemResposta";
import { usePainelDePedidosAberto } from "@/features/delivery/hooks/centralPedidosDelivery";
import { focoRecente } from "@/features/delivery/regras/focoDoPedido";
import { acessoAoDelivery } from "@/features/delivery/regras/acessoAoDelivery";
import { STATUS_AGENDADO, agendadosParaComecar, diaEHoraDoPedido, ordenarPorHorario, textoDoHorario } from "@/features/delivery/regras/agendamento";
import ComecarPreparo from "@/features/delivery/componentes/ComecarPreparo";
import HorarioAgendado from "@/features/delivery/componentes/HorarioAgendado";
import { hojeLocalISO } from "@/utils/datas";
import "../modulos.css";
import "./DeliveryModulo.css";

/**
 * DeliveryModulo — tela mobile de Delivery no Palm (hub "Mais").
 *
 * Mesma fonte de dados da AbaPedidos do desktop (DeliveryView): tudo o que é
 * regra de negócio (fluxo de status, cores, rótulos, WhatsApp, formatação de
 * dinheiro/endereço/tempo) vem pronto de src/features/delivery/dados/deliveryPedidos.js — aqui só
 * existe apresentação + o laço de carregar/recarregar a lista.
 *
 * A lista vem do mesmo hook do desktop (usePedidosDelivery): pedido novo do
 * cliente e mudança feita por outro operador chegam sozinhos, sem o garçom
 * precisar tocar em nada, e no celular isso importa mais ainda, porque a tela
 * fica no bolso. O hook relê quando o tempo real volta depois de cair e
 * pergunta por pedido novo a cada minuto; o botão de atualizar no header
 * continua como atalho para quem não quer esperar.
 *
 * O aviso de pedido novo (som, notificação, aviso por cima da tela) é da
 * central do app e vale em qualquer tela do Palm; com este módulo aberto o
 * aviso por cima não aparece, porque o pedido já está aqui.
 */

// O chip da retirada pronta (rodada 291) fica logo depois do "Saiu p/
// entrega": o pedido que espera o cliente no balcão não está na rua.
const PRONTO_PARA_RETIRAR = "pronto_para_retirar";
const CHIPS = ["recebido", "em_preparo", "saiu_entrega", PRONTO_PARA_RETIRAR, "entregue"];

const ROTULOS_CHIP = {
  agendado: "Agendados",
  recebido: "Recebidos",
  em_preparo: "Em preparo",
  saiu_entrega: "Saiu p/ entrega",
  [PRONTO_PARA_RETIRAR]: "Pronto p/ retirar",
  entregue: "Entregues",
};

/** O chip em que o pedido aparece: a retirada pronta tem o dela. */
function chipDoPedido(pedido) {
  const status = pedido?.status;
  if (status === "saiu_entrega" && ehRetirada(pedido)) return PRONTO_PARA_RETIRAR;
  return status;
}

const VAZIOS = {
  recebido: {
    Icone: LuBike,
    titulo: "Nenhum pedido novo",
    texto: "Quando um cliente pedir pelo cardápio online, ele aparece aqui na hora.",
  },
  em_preparo: {
    Icone: LuClock,
    titulo: "Nada em preparo agora",
    texto: "Pedidos aceitos ficam aqui até saírem para entrega.",
  },
  saiu_entrega: {
    Icone: LuTruck,
    titulo: "Ninguém em rota agora",
    texto: "Pedidos que saíram para entrega aparecem aqui.",
  },
  [PRONTO_PARA_RETIRAR]: {
    Icone: LuClock,
    titulo: "Nenhuma retirada esperando",
    texto: "Pedidos de retirada prontos ficam aqui até o cliente buscar.",
  },
  entregue: {
    Icone: LuCircleCheck,
    titulo: "Nenhuma entrega concluída ainda",
    texto: "Os pedidos que você finalizar ficam listados aqui.",
  },
};

// statusCor() devolve 6 tons possíveis (blue/amber/accent/green/red/muted),
// mas o cartão e o badge dos módulos só têm 4 variantes prontas. accent
// (saiu_entrega) e muted caem em "azul" — é informativo, não erro nem
// conclusão — em vez de inventar uma cor nova fora do design system.
function classeCorStatus(status) {
  const cor = statusCor(status);
  if (cor === "blue") return "azul";
  if (cor === "amber") return "warn";
  if (cor === "green") return "green";
  if (cor === "red") return "red";
  return "azul";
}

const CORES_PARA_BADGE = { azul: "info", warn: "warn", green: "ok", red: "erro" };

function classeBadge(status) {
  return CORES_PARA_BADGE[classeCorStatus(status)];
}

function pedidosDoDia(pedidos) {
  const hoje = new Date().toDateString();
  // O agendado conta no dia em que começar (rodada 300).
  return pedidos.filter((p) => p.status !== STATUS_AGENDADO && new Date(p.created_at).toDateString() === hoje).length;
}

export default function DeliveryModulo({ onVoltar }) {
  const { currentUser, tenant, moduloHabilitado } = useSessao();
  const central = usePainelDePedidosAberto();
  // Quem vê os pedidos, anda com eles e cancela: a regra única do delivery, a
  // mesma do computador (rodada 291). Antes o celular mostrava avançar e
  // cancelar a quem entrasse, sem olhar o cargo.
  const acesso = useMemo(() => acessoAoDelivery(currentUser, moduloHabilitado), [currentUser, moduloHabilitado]);

  // Fonte única da lista: o hook já carrega, assina o realtime e expõe o
  // recarregar manual. `pedidos` pode vir null quando a consulta falha.
  const { pedidos: pedidosBrutos, carregando, erro, recarregar } = usePedidosDelivery();
  // O mesmo avanço do computador: na entrega, a venda nasce com a receita no
  // Financeiro e o estoque baixa por este gancho.
  const { avancar: avancarPedido } = useAvancarPedidoDelivery();
  const pedidos = useMemo(() => pedidosBrutos ?? [], [pedidosBrutos]);
  const erroCarga = erro ? "Não conseguimos carregar os pedidos." : "";

  // O que a mensagem do WhatsApp promete e nomeia, como no computador: o
  // tempo de preparo da config do delivery (confirmação) e o nome do
  // entregador (saiu para entrega). Falha ao carregar não trava nada: a
  // mensagem sai sem essas duas partes.
  const [tempoPreparo, setTempoPreparo] = useState(null);
  // A loja que não aceita retirada não precisa do chip da retirada vazio.
  const [permiteRetirada, setPermiteRetirada] = useState(false);
  const [entregadores, setEntregadores] = useState([]);
  useEffect(() => {
    let vivo = true;
    carregarConfigDelivery()
      .then(({ data }) => {
        if (!vivo) return;
        setTempoPreparo(data?.tempo_preparo_min ?? null);
        setPermiteRetirada(Boolean(data?.permite_retirada));
      })
      .catch(() => {});
    listarEntregadores().then(({ data }) => {
      if (vivo) setEntregadores(Array.isArray(data) ? data : []);
    });
    return () => { vivo = false; };
  }, []);

  const [filtroEscolhido, setFiltro] = useState(STATUS_FLUXO[0]);
  // Toque no aviso ou na notificação do sistema: mostra a etapa em que o
  // pedido está. Só o toque de agora há pouco; o foco de um toque de horas
  // atrás fica guardado na central e não pode mudar o filtro de quem abre o
  // módulo pelo Mais depois.
  const foco = central?.foco;
  // A retirada pronta abre no chip dela: o pedido do aviso é procurado na
  // lista para saber o tipo.
  const tipoDoFoco = foco ? (pedidosBrutos ?? []).find((p) => String(p?.id) === String(foco.id))?.tipo_entrega : undefined;
  useEffect(() => {
    if (focoRecente(foco) && [STATUS_AGENDADO, ...STATUS_FLUXO].includes(foco.status)) {
      setFiltro(chipDoPedido({ status: foco.status, tipo_entrega: tipoDoFoco }));
    }
  }, [foco, tipoDoFoco]);
  const [expandidos, setExpandidos] = useState(() => new Set());
  const [itensCache, setItensCache] = useState({});
  const [processando, setProcessando] = useState({});
  const [confirmandoCancelarId, setConfirmandoCancelarId] = useState(null);
  const [mensagem, setMensagem] = useState(null);

  // `carregando` do hook só cobre a primeira carga. O toque no botão de
  // atualizar precisa de resposta visível na hora — sem isso o garçom fica
  // sem saber se o toque pegou e toca de novo.
  const [atualizando, setAtualizando] = useState(false);
  const atualizar = async () => {
    if (atualizando) return;
    setAtualizando(true);
    await recarregar();
    setAtualizando(false);
  };
  const ocupado = carregando || atualizando;

  // O realtime traz os pedidos; o relógio do "tempo decorrido" é que precisa
  // correr sozinho, igual ao tick da Cozinha e do KDS de desktop.
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((t) => t + 1), 60000);
    return () => clearInterval(id);
  }, []);

  const porStatus = useMemo(() => {
    const grupos = { agendado: [], recebido: [], em_preparo: [], saiu_entrega: [], [PRONTO_PARA_RETIRAR]: [], entregue: [] };
    for (const pedido of pedidos) {
      const chip = chipDoPedido(pedido);
      grupos[grupos[chip] ? chip : "recebido"].push(pedido);
    }
    // Fila, preparo e rota: o pedido mais antigo primeiro — é o próximo a
    // agir. Entregues: o mais recente no topo, como um registro do que
    // acabou de fechar.
    const porCriacao = (a, b) => new Date(a.created_at) - new Date(b.created_at);
    grupos.recebido.sort(porCriacao);
    grupos.em_preparo.sort(porCriacao);
    grupos.saiu_entrega.sort(porCriacao);
    grupos[PRONTO_PARA_RETIRAR].sort(porCriacao);
    grupos.entregue.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    grupos.agendado = ordenarPorHorario(grupos.agendado);
    return grupos;
  }, [pedidos]);

  // A etapa Agendados só existe quando há algum: a loja que não agenda vê a tela
  // de sempre, e começado o último a lista volta para os Recebidos (rodada 300
  // da main). O chip da retirada pronta só aparece na loja que aceita retirada,
  // ou quando há pedido nele, ou quando é o escolhido (rodada 291).
  const chipsVisiveis = [
    ...(porStatus.agendado.length > 0 ? [STATUS_AGENDADO] : []),
    ...CHIPS.filter(
      (c) => c !== PRONTO_PARA_RETIRAR || permiteRetirada || porStatus[c].length > 0 || filtroEscolhido === c,
    ),
  ];
  const filtro = chipsVisiveis.includes(filtroEscolhido) ? filtroEscolhido : STATUS_FLUXO[0];
  const lista = porStatus[filtro] ?? [];

  const emRota = porStatus.saiu_entrega.length;
  const hoje = pedidosDoDia(pedidos);
  const subtitulo =
    emRota > 0
      ? emRota === 1
        ? "1 pedido em rota"
        : `${emRota} pedidos em rota`
      : hoje === 1
        ? "1 pedido hoje"
        : `${hoje} pedidos hoje`;

  const avancar = async (pedido) => {
    const proximo = proximoStatus(pedido.status);
    if (!proximo || processando[pedido.id]) return;
    setProcessando((prev) => ({ ...prev, [pedido.id]: true }));
    setMensagem(null);
    const { error, etapa } = await avancarPedido(pedido);
    setProcessando((prev) => ({ ...prev, [pedido.id]: false }));
    if (error) {
      setMensagem({
        tipo: "erro",
        texto: etapa === "venda"
          ? mensagemFalhaNaVenda(error)
          : mensagemFalhaNaTroca(error, "Não foi possível atualizar o pedido. Toque para tentar de novo."),
      });
      return;
    }
    // A retirada fala de retirada (rodada 291).
    setMensagem({ tipo: "ok", texto: `Pedido #${pedido.numero}: ${statusLabel(proximo, pedido.tipo_entrega).toLowerCase()}.` });
    await recarregar();
  };

  const dizerQueComecou = (pedido) => setMensagem({ tipo: "ok", texto: `Pedido #${pedido.numero}: em preparo, foi para a cozinha.` });
  const { anotarFalha, tirarDuvida, jaConfirmado, cancelarDaqui } = useComecoSemResposta({
    pedidos,
    aoConfirmar: dizerQueComecou,
    aoSaberCancelado: (pedido) => setMensagem({ tipo: "erro", texto: `O pedido #${pedido.numero} foi cancelado.` }),
  });

  // O botão do agendado (ComecarPreparo) já falou com o banco. Se o toque anterior
  // daqui ficou sem resposta, foi ele que começou, e não outro aparelho.
  const aoComecar = async (pedido, { jaComecou }) => {
    // A releitura chegou antes desta resposta, e o recado certo já está na tela.
    if (jaComecou && jaConfirmado(pedido)) return;
    if (!tirarDuvida(pedido) && jaComecou) {
      setMensagem({ tipo: "ok", texto: `O pedido #${pedido.numero} já tinha sido começado em outro aparelho.` });
    } else {
      dizerQueComecou(pedido);
    }
    await recarregar();
  };

  // Falhou: pode ser que outro aparelho tenha cancelado e o tempo real tenha
  // perdido a mudança. Reler tira daqui o cartão que não vale mais.
  const aoFalharAoComecar = async (pedido, texto, error) => {
    if (jaConfirmado(pedido)) return;
    anotarFalha(pedido, error);
    setMensagem({ tipo: "erro", texto });
    await recarregar();
  };

  const pedirCancelar = (pedido) => setConfirmandoCancelarId(pedido.id);
  const voltarCancelar = () => setConfirmandoCancelarId(null);

  const confirmarCancelar = async (pedido) => {
    if (processando[pedido.id]) return;
    setProcessando((prev) => ({ ...prev, [pedido.id]: true }));
    setMensagem(null);
    const { error } = await cancelarDaqui(pedido, () => cancelarPedido(pedido, currentUser));
    setProcessando((prev) => ({ ...prev, [pedido.id]: false }));
    setConfirmandoCancelarId(null);
    if (error) {
      setMensagem({ tipo: "erro", texto: mensagemFalhaNaTroca(error, "Não foi possível cancelar o pedido. Toque para tentar de novo.") });
      // A resposta pode ter se perdido com o pedido cancelado: a releitura diz.
      await recarregar();
      return;
    }
    setMensagem({ tipo: "ok", texto: `Pedido #${pedido.numero} cancelado.` });
    await recarregar();
  };

  const toggleItens = async (pedido) => {
    setExpandidos((prev) => {
      const novo = new Set(prev);
      if (novo.has(pedido.id)) {
        novo.delete(pedido.id);
      } else {
        novo.add(pedido.id);
      }
      return novo;
    });
    // Refaz a busca quando a anterior falhou: sem isso o erro ficava em cache
    // e o pedido mostrava "Sem itens detalhados." para sempre — um pedido com
    // itens parecia um pedido vazio, e o entregador saía sem a comida certa.
    const cache = itensCache[pedido.id];
    if (!cache || cache.erro) {
      setItensCache((prev) => ({ ...prev, [pedido.id]: { carregando: true, dados: null, erro: false } }));
      const { data, error } = await carregarItensPedido(pedido.id);
      setItensCache((prev) => ({
        ...prev,
        [pedido.id]: { carregando: false, dados: error ? null : data ?? [], erro: Boolean(error) },
      }));
    }
  };

  return (
    <div className="mod-tela">
      <header className="mod-header">
        <div className="mod-header__textos">
          <h1 className="mod-header__titulo">Delivery</h1>
          <p className="mod-header__subtitulo">{subtitulo}</p>
        </div>
        <div className="delivery-modulo__headerAcoes">
          <button
            type="button"
            className="delivery-modulo__atualizar"
            onClick={atualizar}
            disabled={ocupado}
            aria-label="Atualizar pedidos"
          >
            <LuRefreshCw
              aria-hidden="true"
              className={ocupado ? "delivery-modulo__girando" : undefined}
            />
          </button>
          <button type="button" className="mod-header__voltar" onClick={onVoltar} aria-label="Voltar">
            <LuArrowLeft aria-hidden="true" />
          </button>
        </div>
      </header>

      {acesso.verPedidos && (
        <div className="mod-chips" role="tablist" aria-label="Etapa do pedido">
          {chipsVisiveis.map((status) => (
            <button
              key={status}
              type="button"
              role="tab"
              aria-selected={filtro === status}
              className={`mod-chip${filtro === status ? " mod-chip--ativo" : ""}`}
              onClick={() => setFiltro(status)}
            >
              {ROTULOS_CHIP[status]}
              {/* Uma etapa de cada vez na tela: a hora de começar não pode passar
                  calada com os Recebidos na frente. */}
              {status === STATUS_AGENDADO && agendadosParaComecar(porStatus.agendado).length > 0 ? (
                <LuBellRing className="delivery-modulo__chamando" role="img" aria-label="Hora de começar" />
              ) : null}
              <span className="mod-chip__contador">{porStatus[status].length}</span>
            </button>
          ))}
        </div>
      )}

      {mensagem ? (
        <p
          className={`delivery-modulo__mensagem delivery-modulo__mensagem--${mensagem.tipo}`}
          role={mensagem.tipo === "erro" ? "alert" : "status"}
        >
          {mensagem.texto}
        </p>
      ) : null}

      {!acesso.verPedidos ? (
        <div className="mod-vazio">
          <LuBike aria-hidden="true" />
          <p className="mod-vazio__titulo">Pedidos do delivery</p>
          <p className="mod-vazio__texto">
            Os pedidos do delivery ficam com o caixa, o gerente e o administrador.
          </p>
        </div>
      ) : carregando ? (
        <p className="mod-carregando">Carregando pedidos…</p>
      ) : erroCarga && pedidos.length === 0 ? (
        <div className="delivery-modulo__erroCarga">
          <p className="mod-erro" role="alert">
            {erroCarga}
          </p>
          <button
            type="button"
            className="mod-botao mod-botao--fantasma"
            onClick={atualizar}
            disabled={ocupado}
          >
            {atualizando ? "Tentando…" : "Tentar de novo"}
          </button>
        </div>
      ) : (
        <>
          {/* Falha COM pedidos carregados: faixa em cima, lista intacta. A
              tela de erro cheia trocava a lista por um aviso — o entregador
              perdia de vista os pedidos em rota por uma piscada de rede. A
              decisão olha `pedidos`, não `lista`: o chip pode estar
              legitimamente vazio (nenhum pedido naquela etapa). */}
          {erroCarga && (
            <div className="delivery-modulo__faixaErro" role="alert">
              <span className="delivery-modulo__faixaErro-texto">
                Não conseguimos atualizar agora. Estes são os pedidos da última
                atualização que deu certo.
              </span>
              <button
                type="button"
                className="mod-botao mod-botao--fantasma"
                onClick={atualizar}
                disabled={ocupado}
              >
                {atualizando ? "Tentando…" : "Tentar de novo"}
              </button>
            </div>
          )}
          {lista.length === 0 ? (
            <Vazio filtro={filtro} />
          ) : (
            <div className="mod-lista">
              {lista.map((pedido) => (
                <CartaoPedido
                  key={pedido.id}
                  pedido={pedido}
                  loja={{
                    nome: tenant?.nome,
                    tempoPreparo,
                    entregador: entregadores.find((e) => String(e.id) === String(pedido.entregador_id))?.nome,
                  }}
                  expandido={expandidos.has(pedido.id)}
                  itensInfo={itensCache[pedido.id]}
                  processando={Boolean(processando[pedido.id])}
                  confirmandoCancelar={confirmandoCancelarId === pedido.id}
                  podeAvancar={acesso.avancar}
                  podeCancelarNoCargo={acesso.cancelar}
                  onToggle={() => toggleItens(pedido)}
                  onAvancar={() => avancar(pedido)}
                  onPedirCancelar={() => pedirCancelar(pedido)}
                  onConfirmarCancelar={() => confirmarCancelar(pedido)}
                  onVoltarCancelar={voltarCancelar}
                  operador={currentUser?.username}
                  onComecou={(r) => aoComecar(pedido, r)}
                  onErroAoComecar={(texto, error) => aoFalharAoComecar(pedido, texto, error)}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Vazio({ filtro }) {
  const { Icone, titulo, texto } = VAZIOS[filtro] ?? VAZIOS.recebido;
  return (
    <div className="mod-vazio">
      <Icone aria-hidden="true" />
      <p className="mod-vazio__titulo">{titulo}</p>
      <p className="mod-vazio__texto">{texto}</p>
    </div>
  );
}

function CartaoPedido({
  pedido,
  loja,
  expandido,
  itensInfo,
  processando,
  confirmandoCancelar,
  podeAvancar,
  podeCancelarNoCargo,
  onToggle,
  onAvancar,
  onPedirCancelar,
  onConfirmarCancelar,
  onVoltarCancelar,
  operador,
  onComecou,
  onErroAoComecar,
}) {
  const corClasse = classeCorStatus(pedido.status);
  const acaoLabel = podeAvancar ? rotuloAcao(pedido.status, pedido.tipo_entrega) : null;
  const endereco = resumoEndereco(pedido);
  // A mesma mensagem do computador, com o nome da loja, o tempo de preparo,
  // o entregador e a etapa do pedido (confirmação, saiu para entrega). A
  // lista de itens entra quando o cartão já foi aberto, que é quando ela foi
  // buscada.
  const zap = linkWhatsAppDoPedido(pedido, loja, itensInfo?.dados ?? []);
  // Cancelar é da gerência (regras/acessoAoDelivery.js).
  const podeCancelarPedido = podeCancelarNoCargo && podeCancelar(pedido.status);
  const agendado = pedido.status === STATUS_AGENDADO;
  // Começa o agendado quem anda com o pedido: o caixa, o gerente e o
  // administrador, os mesmos que o banco deixa começar (CARGOS_QUE_COMECAM).
  const comecar = agendado && podeAvancar;
  const marcado = agendado || pedido.status === "entregue" ? "" : textoDoHorario(diaEHoraDoPedido(pedido), hojeLocalISO());
  const temAcoes = comecar || Boolean(acaoLabel) || Boolean(zap) || podeCancelarPedido;

  return (
    <article className={`mod-cartao mod-cartao--${corClasse}`}>
      <button
        type="button"
        className="delivery-modulo__toque"
        onClick={onToggle}
        aria-expanded={expandido}
      >
        <div className="mod-cartao__topo">
          <span className="mod-cartao__titulo">
            #{pedido.numero} · {pedido.cliente_nome || "Cliente"}
          </span>
          {!agendado && <span className="mod-cartao__sub">{tempoDecorrido(pedido.created_at)}</span>}
        </div>

        {agendado ? <HorarioAgendado pedido={pedido} /> : null}
        {marcado ? <p className="delivery-modulo__marcado">Marcado para {marcado}</p> : null}

        {endereco ? <p className="delivery-modulo__endereco">{endereco}</p> : null}

        <div className="mod-linha">
          <span>{resumoPagamento(pedido)}</span>
          <strong>{formatarReais(pedido.total)}</strong>
        </div>

        <div className="delivery-modulo__rodapeCartao">
          <span className={`mod-badge mod-badge--${classeBadge(pedido.status)}`}>
            {statusLabel(pedido.status, pedido.tipo_entrega)}
          </span>
          <span className="delivery-modulo__toggleItens">
            {expandido ? "Ocultar itens" : "Ver itens"}
            {expandido ? <LuChevronDown aria-hidden="true" /> : <LuChevronRight aria-hidden="true" />}
          </span>
        </div>
      </button>

      {expandido ? (
        <div className="delivery-modulo__itens">
          {itensInfo?.carregando ? (
            <p className="delivery-modulo__itensEstado">Carregando itens…</p>
          ) : itensInfo?.erro ? (
            <p className="mod-erro" role="alert">
              Não deu para carregar os itens. Feche e abra o pedido para tentar de novo.
            </p>
          ) : itensInfo?.dados?.length ? (
            itensInfo.dados.map((item) => {
              // Escolhas escritas pelo servidor; pedido antigo sem elas mostra
              // só o item, nunca o código cru das opções.
              const escolhas = textoDasEscolhas(item);
              return (
                <div key={item.id} className="delivery-modulo__item">
                  <span>
                    {item.qtd}× {item.nome}
                  </span>
                  {item.obs ? <span className="delivery-modulo__itemObs">, {item.obs}</span> : null}
                  {escolhas ? <span className="delivery-modulo__itemEscolhas">{escolhas}</span> : null}
                </div>
              );
            })
          ) : (
            <p className="delivery-modulo__itensEstado">Sem itens detalhados.</p>
          )}
        </div>
      ) : null}

      {temAcoes ? (
        <div className="delivery-modulo__acoes">
          {comecar ? (
            <ComecarPreparo pedido={pedido} operador={operador} podeCancelar={podeCancelarPedido} onComecou={onComecou} onErro={onErroAoComecar} />
          ) : null}
          {acaoLabel ? (
            <button
              type="button"
              className="mod-botao mod-botao--primario mod-botao--bloco"
              onClick={onAvancar}
              disabled={processando}
            >
              {processando ? "Atualizando…" : acaoLabel}
            </button>
          ) : null}

          {zap || podeCancelarPedido ? (
            <div className="delivery-modulo__secundarias">
              {zap ? (
                <a
                  href={zap}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="delivery-modulo__zap"
                >
                  <LuMessageCircle aria-hidden="true" />
                  Falar no WhatsApp
                </a>
              ) : (
                <span />
              )}

              {podeCancelarPedido ? (
                confirmandoCancelar ? (
                  <div className="delivery-modulo__confirmarCancelar">
                    <button
                      type="button"
                      className="mod-botao mod-botao--fantasma"
                      onClick={onVoltarCancelar}
                      disabled={processando}
                    >
                      Voltar
                    </button>
                    <button
                      type="button"
                      className="delivery-modulo__cancelarConfirmar"
                      onClick={onConfirmarCancelar}
                      disabled={processando}
                    >
                      {processando ? "Cancelando…" : "Cancelar mesmo"}
                    </button>
                  </div>
                ) : (
                  <button type="button" className="delivery-modulo__cancelar" onClick={onPedirCancelar}>
                    <LuX aria-hidden="true" />
                    Cancelar
                  </button>
                )
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
