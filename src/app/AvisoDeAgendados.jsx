import { useCallback, useEffect, useMemo, useState } from "react";
import { LuBellRing, LuChevronDown, LuMessageCircle, LuX } from "react-icons/lu";
import ComecarPreparo from "@/features/delivery/componentes/ComecarPreparo";
import HorarioAgendado from "@/features/delivery/componentes/HorarioAgendado";
import { linkDaConfirmacaoDoAgendado } from "@/features/delivery/dados/confirmacaoNoWhatsapp";
import { useComecoSemResposta } from "@/features/delivery/hooks/useComecoSemResposta";
import { useHoraDosAgendados } from "@/features/delivery/hooks/useHoraDosAgendados";
import { useListaPedidosDelivery } from "@/features/delivery/hooks/usePedidosDelivery";
import { useSomDosPedidos } from "@/features/delivery/hooks/useSomDosPedidos";
import { lerPreferenciaDeAvisos, tituloDosAgendados } from "@/features/delivery/regras/deliveryAlertas";
import BotaoAtivarSom from "./BotaoAtivarSom";
import "./AvisoPedidosDelivery.css";
import "./AvisoDeAgendados.css";

/** Quanto tempo fica na tela o recado que só se lê. O que tem botão espera a pessoa. */
const RECADO_MS = 8_000;

/** De quanto em quanto tempo o "há 12 min" anda. */
const RELOGIO_MS = 30_000;

/**
 * A hora de começar o pedido agendado, para quem pode começar e não abre o
 * Delivery: o Caixa padrão (rodada 300, ajuste 1). Aparece por cima de qualquer
 * tela, com o som do pedido novo, e o Começar o preparo fica no próprio aviso,
 * porque não há outra tela para onde levar a pessoa.
 *
 * Intuitivo porque repete o cartão do quadro de pedidos (a hora grande, há quanto
 * tempo atrasou, um botão só) e resolve ali mesmo. Quem está cobrando toca no X e
 * o aviso encolhe para uma faixa no alto, que empurra a tela para baixo em vez de
 * cobrir os botões dela (ajuste 2) e continua à vista até o pedido começar: ele
 * não some, porque é o único caminho que esta pessoa tem. Na loja que confirma pelo
 * WhatsApp, o recado de que começou traz a mensagem ao cliente pronta, num botão.
 *
 * @param {object} props
 * @param {{username?: string, name?: string, role?: string}} [props.operador] quem está no
 *   sistema, inteiro: o login, o nome e o cargo vão para o registro do Começar o preparo
 * @param {{ id?: string, nome?: string }} [props.loja] o estabelecimento aberto
 */
export default function AvisoDeAgendados({ operador, loja }) {
  const { pedidos: lidos, carregando, recarregar } = useListaPedidosDelivery({ soAgendados: true, tenantId: loja?.id });
  // O que o banco acabou de dizer que começou sai na hora. A releitura pode falhar
  // ou voltar vazia sem prova, e aí a lista fica como estava, com o botão de um
  // pedido que já foi para a cozinha.
  const [comecados, setComecados] = useState([]);
  const pedidos = useMemo(() => lidos.filter((p) => !comecados.includes(p.id)), [lidos, comecados]);
  // O gosto deste aparelho, que se muda no quadro de pedidos do Delivery.
  const [avisosLigados] = useState(lerPreferenciaDeAvisos);
  // A loja que não agenda não tem o que ouvir: o som só é assunto quando há pedido.
  const comSom = avisosLigados && pedidos.length > 0;
  const { som, ativarSom } = useSomDosPedidos({ ativo: comSom });
  const { paraComecar, novos, dispensar, reabrir } = useHoraDosAgendados({ ativo: true, pedidos, carregando, avisosLigados });

  // Um recado novo toma o lugar do anterior, menos o que ainda tem o cliente para
  // avisar: começar o pedido seguinte não pode apagar a mensagem do primeiro.
  const [recados, setRecados] = useState([]);
  const dizer = useCallback((recado) => setRecados((antes) => [...antes.filter((r) => r.link && r.id !== recado.id), recado]), []);
  const tirar = (recado) => setRecados((antes) => antes.filter((r) => r !== recado));
  useEffect(() => {
    if (!recados.some((r) => !r.link)) return undefined;
    const t = setTimeout(() => setRecados((antes) => antes.filter((r) => r.link)), RECADO_MS);
    return () => clearTimeout(t);
  }, [recados]);

  const temAtraso = paraComecar.length > 0;
  const [, redesenhar] = useState(0);
  useEffect(() => {
    if (!temAtraso) return undefined;
    const t = setInterval(() => redesenhar((n) => n + 1), RELOGIO_MS);
    return () => clearInterval(t);
  }, [temAtraso]);

  // O toque que ficou sem resposta, e só a releitura mostrou no que deu.
  const { anotarFalha, tirarDuvida, jaConfirmado } = useComecoSemResposta({
    pedidos,
    aoConfirmar: (pedido) => aoComecar(pedido, { jaComecou: false }),
    aoSaberCancelado: (pedido) => dizer({ id: "falha", tipo: "erro", texto: `O pedido ${pedido.numero} foi cancelado.` }),
  });
  const aoComecar = async (pedido, { jaComecou }) => {
    // A releitura chegou antes desta resposta, e o recado certo já está na tela.
    if (jaComecou && jaConfirmado(pedido)) return;
    // Sem a resposta do toque anterior daqui, "já começou" é ele, e não outro aparelho.
    const foiDaqui = tirarDuvida(pedido) || !jaComecou;
    setComecados((antes) => [...antes, pedido.id]);
    recarregar();
    if (!foiDaqui) {
      dizer({ id: pedido.id, tipo: "ok", texto: `O pedido ${pedido.numero} já tinha sido começado em outro aparelho.` });
      return;
    }
    const recado = { id: pedido.id, tipo: "ok", texto: `Pedido ${pedido.numero}: em preparo, foi para a cozinha.` };
    dizer(recado);
    const link = await linkDaConfirmacaoDoAgendado(pedido, loja?.nome);
    if (link) dizer({ ...recado, link });
  };
  const aoFalhar = (pedido, texto, error) => {
    if (jaConfirmado(pedido)) return;
    anotarFalha(pedido, error);
    dizer({ id: "falha", tipo: "erro", texto });
    recarregar();
  };

  const mostrarSom = comSom && som === "bloqueado";
  // Com a faixa já na tela, o pedido seguinte abre o aviso e ela fica: tirá-la
  // faria a tela subir debaixo do dedo de quem está cobrando.
  const encolhido = paraComecar.length > novos.length;

  return (
    <>
      {encolhido && (
        <button type="button" className="aviso-agendados__faixa" onClick={reabrir}>
          <LuBellRing className="aviso-agendados__faixa-icone" aria-hidden="true" />
          <span className="aviso-agendados__faixa-texto">
            {paraComecar.length === 1 ? "1 pedido agendado para começar" : `${paraComecar.length} pedidos agendados para começar`}
          </span>
          <LuChevronDown className="aviso-agendados__faixa-icone" aria-hidden="true" />
        </button>
      )}

      {(recados.length > 0 || novos.length > 0 || mostrarSom) && (
        <div className="aviso-delivery">
          {recados.length > 0 && (
            <div className="aviso-agendados__recados">
              {recados.map((recado) => (
                <div
                  key={recado.id}
                  className={`aviso-agendados__recado aviso-agendados__recado--${recado.tipo}${recado.link ? " aviso-agendados__recado--com-acao" : ""}`}
                  role={recado.tipo === "erro" ? "alert" : "status"}
                >
                  <p className="aviso-agendados__recado-texto">{recado.texto}</p>
                  {recado.link && (
                    <>
                      <button type="button" className="aviso-delivery__fechar" onClick={() => tirar(recado)} aria-label="Fechar aviso" title="Fechar aviso">
                        <LuX aria-hidden="true" />
                      </button>
                      <a className="aviso-agendados__avisar" href={recado.link} target="_blank" rel="noopener noreferrer" onClick={() => tirar(recado)}>
                        <LuMessageCircle aria-hidden="true" /> Avisar o cliente no WhatsApp
                      </a>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}

          {novos.length > 0 && (
            <section className="aviso-agendados">
              <div className="aviso-agendados__topo">
                <LuBellRing className="aviso-delivery__icone" aria-hidden="true" />
                <p className="aviso-agendados__titulo" role="alert">{tituloDosAgendados(paraComecar)}</p>
                <button type="button" className="aviso-delivery__fechar" onClick={dispensar} aria-label="Deixar para depois" title="Deixar para depois">
                  <LuX aria-hidden="true" />
                </button>
              </div>
              <ul className="aviso-agendados__lista">
                {paraComecar.map((pedido) => (
                  <li key={pedido.id} className="aviso-agendados__pedido">
                    <p className="aviso-agendados__quem">{[`Pedido ${pedido.numero}`, pedido.cliente_nome].filter(Boolean).join(", ")}</p>
                    <HorarioAgendado pedido={pedido} />
                    <ComecarPreparo pedido={pedido} operador={operador} onComecou={(r) => aoComecar(pedido, r)} onErro={(texto, error) => aoFalhar(pedido, texto, error)} />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {mostrarSom && <BotaoAtivarSom onAtivar={ativarSom} />}
        </div>
      )}
    </>
  );
}
