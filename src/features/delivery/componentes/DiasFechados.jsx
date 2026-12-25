import { Fragment, useId, useState } from "react";
import { LuCalendarOff, LuPlus } from "react-icons/lu";
import { useCentralPedidosDelivery } from "@/features/delivery/hooks/centralPedidosDelivery";
import { useDiasFechados } from "@/features/delivery/hooks/useDiasFechados";
import { podeLigarAgendamento } from "@/features/delivery/regras/agendamento";
import { diaPorExtenso, fechaAgora, pedidosNoPeriodo, proximosFeriados, semDiasFechados, temNoiteQueVira } from "@/features/delivery/regras/diasFechados";
import DiaFechadoLinha from "./DiaFechadoLinha";
import EscolherDiaFechado from "./EscolherDiaFechado";
import PerguntaFechaAgora from "./PerguntaFechaAgora";
import "./DiasFechados.css";

/** Quantos feriados ficam à vista: enche as linhas com três no computador e dois no celular. */
const QUANTOS_FERIADOS = 6;

/**
 * Os dias em que a loja não abre, junto do horário automático, nas Configurações do
 * computador e do celular (rodada 311).
 *
 * Intuitivo porque a pergunta que a pessoa tem ("e no Natal?") já está respondida com um
 * botão: os próximos feriados aparecem pelo nome, e um toque marca. Só pergunta antes
 * quando é hoje e o delivery está aberto, porque aí ele fecha na hora. A lista do que vem
 * pela frente fica em cima, em palavras, e o dia que passou sai sozinho. O que a loja
 * ainda precisa fazer (falar com quem já agendou para o dia) aparece na própria linha,
 * com o caminho.
 *
 * @param {object} props
 * @param {object} props.config a linha de config_delivery que a tela leu
 * @param {(mudar: (config: object) => object) => void} props.onMudarConfig o setConfig dela
 * @param {string} [props.className] a moldura do cartão de cada tela
 */
export default function DiasFechados({ config, onMudarConfig, className = "" }) {
  const idTitulo = useId();
  const central = useCentralPedidosDelivery();
  const { hoje, periodos, salvando, recado, pedidos, naoConferiu, conferirPedidos, marcar, tirar } = useDiasFechados({ config, onMudarConfig });
  const noAutomatico = podeLigarAgendamento(config?.horario);
  const feriados = proximosFeriados(hoje, config?.dias_fechados, QUANTOS_FERIADOS);
  const [perguntando, setPerguntando] = useState("");
  const tocarNoFeriado = ({ dia }, confirmado = false) => {
    const periodo = { de: dia, ate: dia };
    const perguntar = !confirmado && fechaAgora(config, periodo);
    setPerguntando(perguntar ? dia : "");
    if (!perguntar) marcar(periodo);
  };

  const topo = (
    <div>
      <h3 className="dias-fechados__titulo" id={idTitulo}>
        <LuCalendarOff aria-hidden="true" /> Dias em que a loja não abre
      </h3>
      <p className="dias-fechados__ajuda">
        Feriado, folga ou férias. Nesses dias o cardápio online não abre e ninguém agenda
        pedido para eles.
      </p>
    </div>
  );

  if (semDiasFechados(config)) {
    return (
      <section className={`dias-fechados ${className}`} aria-labelledby={idTitulo}>
        {topo}
        <p className="dias-fechados__ajuda">Esta opção fica disponível assim que a atualização do sistema terminar.</p>
      </section>
    );
  }

  return (
    <section className={`dias-fechados ${className}`} aria-labelledby={idTitulo}>
      {topo}

      {!noAutomatico && (
        <p className="dias-fechados__manual">
          No controle manual, quem fecha o delivery nesses dias é você. Para ele fechar sozinho, ligue
          Abrir e fechar automaticamente, preencha o horário e toque em Salvar.
        </p>
      )}

      {periodos.length > 0 ? (
        <ul className="dias-fechados__lista">
          {periodos.map((p) => (
            <DiaFechadoLinha
              key={`${p.de} ${p.ate}`}
              periodo={p}
              hoje={hoje}
              pedidos={pedidosNoPeriodo(pedidos, p, config?.horario)}
              salvando={salvando}
              onTirar={() => tirar(p)}
              onVerPedido={central?.abrirPedido}
            />
          ))}
        </ul>
      ) : (
        <p className="dias-fechados__vazio">
          Nenhum dia marcado.{noAutomatico && " O delivery abre em todos os dias de atendimento."}
        </p>
      )}

      {naoConferiu && (
        <div className="dias-fechados__aviso" role="alert">
          <span>Não deu para conferir se há pedido agendado para os dias marcados.</span>
          <button type="button" className="dias-fechados__botao" onClick={conferirPedidos} disabled={salvando}>
            Conferir de novo
          </button>
        </div>
      )}

      {recado && (
        <p className={`dias-fechados__recado dias-fechados__recado--${recado.tipo}`} role={recado.tipo === "erro" ? "alert" : "status"}>
          {recado.texto}
        </p>
      )}

      <div>
        <div className="dias-fechados__rotulo">Próximos feriados</div>
        <div className="dias-fechados__feriados">
          {feriados.map((f) => (
            <Fragment key={f.dia}>
              <button
                type="button"
                className="dias-fechados__feriado"
                onClick={() => tocarNoFeriado(f)}
                disabled={salvando}
                aria-label={`Marcar ${f.nome}, ${diaPorExtenso(f.dia, hoje)}`}
              >
                <LuPlus aria-hidden="true" />
                <span>
                  <strong>{f.nome}</strong>
                  <span className="dias-fechados__data">{diaPorExtenso(f.dia, hoje)}</span>
                </span>
              </button>
              {perguntando === f.dia && (
                <PerguntaFechaAgora salvando={salvando} onSim={() => tocarNoFeriado(f, true)} onNao={() => setPerguntando("")} />
              )}
            </Fragment>
          ))}
        </div>
        <p className="dias-fechados__ajuda">Feriado da cidade ou do estado não aparece aqui: escolha a data.</p>
      </div>

      <EscolherDiaFechado hoje={hoje} salvando={salvando} fechaAgora={(p) => fechaAgora(config, p)} onMarcar={marcar} />

      {temNoiteQueVira(config?.horario) && (
        <p className="dias-fechados__ajuda">
          A noite da véspera continua até a hora de fechar, mesmo depois da meia-noite.
        </p>
      )}
    </section>
  );
}
