import { useEffect, useMemo, useState, useCallback } from "react";
import { usePedidosDelivery } from "@/features/delivery/hooks/usePedidosDelivery";
import { LuRefreshCw, LuBell, LuBellOff, LuBellRing, LuHourglass, LuWifiOff, LuBike } from "react-icons/lu";
import { statusLabel, ehTerminal, agruparPorStatus, cancelarPedido, comecoSemResposta, mensagemFalhaNaVenda, mensagemFalhaNaTroca } from "@/features/delivery/dados/deliveryPedidos";
import { linkDaConfirmacao } from "@/features/delivery/dados/confirmacaoNoWhatsapp";
import { useAvancarPedidoDelivery } from "@/features/delivery/hooks/useAvancarPedidoDelivery";
import { useComecoSemResposta } from "@/features/delivery/hooks/useComecoSemResposta";
import { usePainelDePedidosAberto } from "@/features/delivery/hooks/centralPedidosDelivery";
import { focoRecente } from "@/features/delivery/regras/focoDoPedido";
import { STATUS_AGENDADO, podeComecarAgendado } from "@/features/delivery/regras/agendamento";
import { notificacoesSuportadas, permissaoNotificacao, pedirPermissaoNotificacao } from "@/features/delivery/regras/deliveryAlertas";
import { baseCorStatus, cssCor } from "./corStatus";
import CardPedido from "./CardPedido";
import { atribuirEntregadorPedido, entregadoresAtivos } from "@/features/delivery/dados/entregadores";
import { carregarConfigDelivery } from "@/features/delivery/dados/admin";
import { useSessao } from "@/context/AppContext";
import { acessoAoDelivery } from "@/features/delivery/regras/acessoAoDelivery";

// Intuitividade (Princípio nº 1): colunas por etapa (kanban) do fluxo, a
// próxima ação em destaque no cartão, contato do cliente a um toque
// (WhatsApp), e estados de vazio/carregando/erro com texto humano.

// Por quanto tempo o cartão aberto pelo aviso de pedido novo fica destacado.
const DESTAQUE_MS = 8000;

/** "2 pedidos em andamento, 1 agendado": o agendado ainda não começou. */
function resumoDoQuadro(abertos, agendados) {
  const andamento = abertos > 0 ? `${abertos} pedido${abertos !== 1 ? "s" : ""} em andamento` : "Nenhum pedido em andamento";
  return agendados > 0 ? `${andamento}, ${agendados} agendado${agendados !== 1 ? "s" : ""}` : andamento;
}

/** O assunto dos avisos de começar um agendado: o que se soube depois tira o de antes. */
const assuntoDoComeco = (pedido) => `comeco-${pedido.id}`;

export default function AbaPedidos({ ehAddon, aviso, entregadores = [] }) {
  const { pedidos, carregando, erro, recarregar } = usePedidosDelivery();
  // O aviso de pedido novo (som, notificação, aviso por cima da tela) mora na
  // central do app e vale em qualquer tela. Esta aba só diz à central que o
  // quadro está na frente, para o aviso por cima não repetir o que já está
  // aqui, e liga ou desliga os avisos deste aparelho.
  const central = usePainelDePedidosAberto();
  // Avançar é o mesmo no computador e no celular: na entrega, a venda nasce
  // com a receita no Financeiro e a baixa do estoque (no banco desde a
  // 20270306), e este gancho cuida do saldo na tela e do rastro.
  const { avancar: avancarPedido } = useAvancarPedidoDelivery();
  const [tick, setTick] = useState(0); // recalcula "há X min" de tempos em tempos

  // A config do delivery decide duas coisas desta aba: se a confirmação
  // no WhatsApp abre ao aceitar, e quanto tempo de preparo prometer na
  // mensagem. Falha ao carregar não trava nada — as duas são opcionais.
  const { tenant, currentUser, moduloHabilitado } = useSessao();
  // Quem anda com o pedido, quem cancela e quem escolhe o entregador: a regra
  // única do delivery, a mesma do celular (rodada 291).
  const acesso = useMemo(() => acessoAoDelivery(currentUser, moduloHabilitado), [currentUser, moduloHabilitado]);
  const [config, setConfig] = useState(null);
  useEffect(() => {
    let ativo = true;
    carregarConfigDelivery().then(({ data }) => {
      if (ativo) setConfig(data ?? null);
    });
    return () => { ativo = false; };
  }, []);

  // O cartão que o aviso de pedido novo mandou abrir fica destacado por uns
  // segundos, para o olho achar o pedido no meio do quadro.
  const foco = central?.foco;
  const [destaqueId, setDestaqueId] = useState(null);
  useEffect(() => {
    if (!focoRecente(foco)) return undefined;
    setDestaqueId(foco.id);
    const t = setTimeout(() => setDestaqueId(null), DESTAQUE_MS);
    return () => clearTimeout(t);
  }, [foco]);

  // Relógio leve só pro rótulo de tempo respirar (1 min). Sem custo de rede.
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 60000);
    return () => clearInterval(t);
  }, []);

  const avisosLigados = Boolean(central?.avisosLigados);
  const alternarAvisosDaCentral = central?.alternarAvisos;
  const alternarAvisos = useCallback(async () => {
    if (!alternarAvisosDaCentral) return;
    // Ligar é um clique: a central aproveita para liberar o som e pedir a
    // notificação do sistema. O som funciona mesmo sem a notificação.
    const resultado = await alternarAvisosDaCentral();
    if (resultado === "ligados_sem_notificacao") {
      aviso("Avisos ligados, com som. Para o alerta do sistema, libere as notificações no navegador.", "info");
    } else if (resultado === "ligados") {
      aviso("Avisos de pedido novo ligados.", "ok");
    }
  }, [alternarAvisosDaCentral, aviso]);

  // Os avisos vêm ligados de fábrica, então ninguém passa pelo clique que
  // pedia a notificação do sistema. Enquanto o navegador nunca foi
  // perguntado, um botão próprio pede, com um clique de verdade.
  const [permissao, setPermissao] = useState(permissaoNotificacao);
  const podePedirNotificacao = avisosLigados && notificacoesSuportadas() && permissao === "default";
  const pedirNotificacao = useCallback(async () => {
    const r = await pedirPermissaoNotificacao();
    setPermissao(r);
    if (r === "granted") aviso("Pronto. O alerta do sistema aparece mesmo com outra janela na frente.", "ok");
    else if (r === "denied") aviso("O navegador não liberou o alerta do sistema. O som continua tocando.", "info");
  }, [aviso]);

  // eslint-disable-next-line react-hooks/exhaustive-deps -- o `tick` força o cálculo de tempos em tempos, para o "há X min" de cada cartão andar sem pedido novo
  const colunas = useMemo(() => agruparPorStatus(pedidos), [pedidos, tick]);
  const agendados = useMemo(() => pedidos.filter((p) => p?.status === STATUS_AGENDADO).length, [pedidos]);
  const abertos = useMemo(
    () => pedidos.filter((p) => !ehTerminal(p?.status ?? "recebido")).length - agendados,
    [pedidos, agendados]
  );

  // A confirmação no WhatsApp, ao aceitar, ao começar um agendado e ao sair para
  // entrega, só na loja que ligou a chave (linkDaConfirmacao).
  const abrirWhatsapp = useCallback(
    async (pedido, status) => {
      const link = await linkDaConfirmacao({ ...pedido, status }, config, {
        nome: tenant?.nome,
        entregador: entregadores.find((e) => String(e.id) === String(pedido.entregador_id))?.nome,
      });
      if (link) window.open(link, "_blank", "noopener,noreferrer");
    },
    [config, tenant, entregadores]
  );

  const avancar = useCallback(
    async (pedido) => {
      const { error, proximo, etapa } = await avancarPedido(pedido);
      if (!proximo) return;
      if (error && etapa === "venda") {
        // O motivo que o servidor deu (loja bloqueada pela mensalidade, cargo
        // sem permissão, etapa errada), ou o "tente de novo" de sempre.
        return aviso(mensagemFalhaNaVenda(error), "err");
      }
      if (error) return aviso(mensagemFalhaNaTroca(error, "Não foi possível atualizar o pedido. Tente novamente."), "err");

      // Aceitar é o momento em que o cliente ainda não sabe se a loja viu o
      // pedido dele — é a angústia dos primeiros minutos. A confirmação
      // abre escrita, para o operador conferir e enviar num toque.
      if (proximo === "em_preparo" || proximo === "saiu_entrega") await abrirWhatsapp(pedido, proximo);

      // A retirada fala de retirada (rodada 291): "pronto para retirar" e
      // "retirado", nunca "saiu para entrega".
      aviso(
        proximo === "entregue"
          ? `Pedido ${pedido.numero} ${statusLabel(proximo, pedido.tipo_entrega).toLowerCase()}, venda registrada.`
          : `Pedido ${pedido.numero}: ${statusLabel(proximo, pedido.tipo_entrega).toLowerCase()}.`,
        "ok",
      );
      await recarregar();
    },
    [aviso, recarregar, avancarPedido, abrirWhatsapp]
  );

  // Começou, mas a resposta se perdeu, e só a releitura mostrou. Sem um toque, o
  // navegador barraria a janela do WhatsApp: o botão dela está no cartão. O recado
  // fica até a pessoa ler, porque é o único a dizer que o cliente não foi avisado.
  const { anotarFalha, tirarDuvida, jaConfirmado, cancelarDaqui } = useComecoSemResposta({
    pedidos,
    aoConfirmar: (pedido) => aviso(
      `Pedido ${pedido.numero}: em preparo, foi para a cozinha.${config?.whatsapp_no_aceite ? " Para avisar o cliente, toque em WhatsApp no cartão dele." : ""}`,
      "ok",
      { fixo: Boolean(config?.whatsapp_no_aceite), chave: assuntoDoComeco(pedido) },
    ),
    aoSaberCancelado: (pedido) => aviso(`O pedido ${pedido.numero} foi cancelado.`, "err", { fixo: true, chave: assuntoDoComeco(pedido) }),
  });

  // O agendado começou (o botão dele é o ComecarPreparo, que fala com o banco).
  // Se foi outro aparelho, a confirmação ao cliente já saiu de lá. Se o toque
  // anterior daqui ficou sem resposta, foi ele que começou.
  const aoComecar = useCallback(
    async (pedido, { jaComecou }) => {
      // A releitura chegou antes desta resposta, e o recado certo já foi dado.
      if (jaComecou && jaConfirmado(pedido)) return;
      if (!tirarDuvida(pedido) && jaComecou) {
        aviso(`O pedido ${pedido.numero} já tinha sido começado em outro aparelho.`, "info", { chave: assuntoDoComeco(pedido) });
      } else {
        await abrirWhatsapp(pedido, "em_preparo");
        aviso(`Pedido ${pedido.numero}: em preparo, foi para a cozinha.`, "ok", { chave: assuntoDoComeco(pedido) });
      }
      await recarregar();
    },
    [aviso, recarregar, abrirWhatsapp, tirarDuvida, jaConfirmado]
  );

  // Falhou: pode ser que outro aparelho tenha cancelado e o tempo real tenha
  // perdido a mudança. Reler tira daqui o cartão que não vale mais.
  const aoFalharAoComecar = useCallback(
    async (pedido, mensagem, error) => {
      if (jaConfirmado(pedido)) return;
      anotarFalha(pedido, error);
      // A que ficou sem resposta diz o que fazer, e fica até a pessoa ler ou a tela saber.
      const chave = assuntoDoComeco(pedido);
      if (comecoSemResposta(error)) aviso(`Pedido ${pedido.numero}: ${mensagem.charAt(0).toLowerCase()}${mensagem.slice(1)}`, "err", { fixo: true, chave });
      else aviso(mensagem, "err", { chave });
      await recarregar();
    },
    [aviso, recarregar, anotarFalha, jaConfirmado]
  );

  const cancelar = useCallback(
    async (pedido) => {
      const { error } = await cancelarDaqui(pedido, () => cancelarPedido(pedido, currentUser));
      if (error) aviso(mensagemFalhaNaTroca(error, "Não foi possível cancelar. Tente novamente."), "err");
      else aviso(`Pedido ${pedido.numero} cancelado.`, "ok", { chave: assuntoDoComeco(pedido) });
      // Relê também quando falhou: a resposta pode ter se perdido com o pedido cancelado.
      await recarregar();
    },
    [aviso, recarregar, currentUser, cancelarDaqui]
  );

  // Atribui/troca entregador (e valor fotografado) num pedido. entregadorId
  // nulo desatribui. Recarrega pra refletir na hora (o realtime também traz,
  // mas o clique do operador precisa de resposta imediata).
  const atribuir = useCallback(
    async (pedido, entregadorId, valor = null) => {
      const { error } = await atribuirEntregadorPedido(pedido.id, entregadorId || null, valor);
      if (error) return aviso("Não foi possível atribuir o entregador. Tente novamente.", "err");
      await recarregar();
    },
    [aviso, recarregar]
  );

  // Só os ativos no seletor, mas garantindo que o entregador já atribuído a um
  // pedido apareça mesmo se tiver sido desativado depois (senão o cartão
  // mostraria "sem entregador" para um pedido que tem um).
  const ativos = useMemo(() => entregadoresAtivos(entregadores), [entregadores]);

  return (
    <>
      {/* Barra de topo: resumo + recarregar manual (fallback sem realtime) */}
      <div className="delivery-view__pedidos-topo">
        <div className="delivery-view__pedidos-resumo">
          {carregando
            ? "Carregando pedidos…"
            : resumoDoQuadro(abertos, agendados)}
        </div>
        <div className="delivery-view__pedidos-acoes">
          {central && (
            <button
              onClick={alternarAvisos}
              className={`delivery-view__btn delivery-view__btn--sm delivery-view__btn--avisos${avisosLigados ? " delivery-view__btn--avisos-ligados" : ""}`}
              title={avisosLigados ? "Avisos de pedido novo ligados neste computador, com som e alerta do sistema, em qualquer tela. Toque para desligar." : "Ligar avisos de pedido novo neste computador, com som e alerta do sistema, em qualquer tela."}
              aria-pressed={avisosLigados}
            >
              {avisosLigados ? <LuBell size={13} /> : <LuBellOff size={13} />}
              {avisosLigados ? "Avisos ligados" : "Ativar avisos"}
            </button>
          )}
          {central && podePedirNotificacao && (
            <button
              onClick={pedirNotificacao}
              className="delivery-view__btn delivery-view__btn--sm delivery-view__btn--avisos"
              title="Mostra um alerta do sistema quando chega pedido, mesmo com outra janela na frente."
            >
              <LuBellRing size={13} /> Permitir alerta do sistema
            </button>
          )}
          <button
            onClick={recarregar}
            className="delivery-view__btn delivery-view__btn--sm delivery-view__btn--atualizar"
            title="Atualizar a lista de pedidos"
          >
            <LuRefreshCw size={13} /> Atualizar
          </button>
        </div>
      </div>

      {carregando ? (
        <div className="delivery-view__vazio">
          <div className="delivery-view__vazio-emoji delivery-view__vazio-emoji--carregando"><LuHourglass aria-hidden="true" /></div>
          <div className="delivery-view__carregando">Carregando pedidos…</div>
        </div>
      ) : erro && pedidos.length === 0 ? (
        <div className="delivery-view__vazio">
          <div className="delivery-view__vazio-emoji"><LuWifiOff aria-hidden="true" /></div>
          <div className="delivery-view__vazio-titulo">Não conseguimos carregar os pedidos</div>
          {/* "Verifique a conexão" era um chute, e chute errado manda o
              operador procurar no lugar errado. O Postgres diz o motivo
              com todas as letras — repassar o texto dele é o que separa
              "a internet caiu" de "falta rodar a migração". */}
          <div className="delivery-view__vazio-desc">
            {erro?.message || "Verifique a conexão e toque em “Atualizar”."}
          </div>
          {/column .* does not exist/i.test(erro?.message ?? "") && (
            <div className="delivery-view__vazio-desc">
              O sistema foi atualizado, mas uma parte dele ainda não. Avise o
              responsável pelo sistema para concluir a atualização.
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Falha COM pedidos na tela: aviso por cima, lista intacta. A tela
              de erro cheia trocava o kanban inteiro por um cartaz — o
              operador perdia de vista todos os pedidos em andamento por uma
              piscada de rede, inclusive o que ele acabou de aceitar. */}
          {erro && (
            <div className="delivery-view__faixa-erro" role="alert">
              <span className="delivery-view__faixa-erro-texto">
                Não conseguimos atualizar agora. Estes são os pedidos da última
                atualização que deu certo.
              </span>
              <button
                type="button"
                onClick={recarregar}
                className="delivery-view__faixa-erro-acao"
              >
                Tentar de novo
              </button>
            </div>
          )}
          {colunas.length === 0 ? (
            <div className="delivery-view__vazio">
              <div className="delivery-view__vazio-emoji"><LuBike aria-hidden="true" /></div>
              <div className="delivery-view__vazio-titulo">Nenhum pedido por aqui ainda</div>
              <div className="delivery-view__vazio-desc">
                Quando um cliente pedir pelo cardápio online, o pedido aparece aqui na hora.
              </div>
            </div>
          ) : (
            <div className="delivery-view__kanban">
              {colunas.map((col) => {
                const base = baseCorStatus(col.status);
                // A cor da etapa é calculada em runtime (6 status possíveis), então entra
                // uma vez como custom property e o CSS da coluna, da bolinha, do contador
                // e do cartão lê `var(--cor-status)`.
                return (
                  <div key={col.chave} className="delivery-view__coluna" style={{ "--cor-status": cssCor(base) }}>
                    <div className="delivery-view__coluna-titulo">
                      <span className="delivery-view__coluna-bolinha" />
                      {col.label}
                      <span className="delivery-view__coluna-contador">
                        {col.pedidos.length}
                      </span>
                    </div>
                    <div className="delivery-view__coluna-cards">
                      {col.pedidos.map((p) => (
                        <CardPedido
                          key={p.id}
                          pedido={p}
                          acesso={acesso}
                          podeComecar={podeComecarAgendado(currentUser)}
                          ehAddon={ehAddon}
                          entregadores={entregadores}
                          entregadoresAtivos={ativos}
                          destacado={String(p.id) === String(destaqueId)}
                          loja={{ nome: tenant?.nome, tempoPreparo: config?.tempo_preparo_min }}
                          onAvancar={() => avancar(p)}
                          onCancelar={() => cancelar(p)}
                          onAtribuirEntregador={atribuir}
                          operador={currentUser?.username}
                          onComecou={(r) => aoComecar(p, r)}
                          onErroAoComecar={(mensagem, error) => aoFalharAoComecar(p, mensagem, error)}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </>
  );
}
