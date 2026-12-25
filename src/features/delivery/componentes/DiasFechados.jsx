import { Fragment, useId, useState } from "react";
import { LuCalendarOff, LuPlus } from "react-icons/lu";
import { useCentralPedidosDelivery } from "@/features/delivery/hooks/centralPedidosDelivery";
import { useDiasFechados } from "@/features/delivery/hooks/useDiasFechados";
import { useToqueDobrado } from "@/features/delivery/hooks/useToqueDobrado";
import { podeLigarAgendamento } from "@/features/delivery/regras/agendamento";
import { diaPorExtenso, fechaAgora, pedidosNoPeriodo, proximosFeriados, semDiasFechados, temNoiteQueVira } from "@/features/delivery/regras/diasFechados";
import ConferenciaDosPedidos from "./ConferenciaDosPedidos";
import DiaFechadoLinha from "./DiaFechadoLinha";
import EscolherDiaFechado from "./EscolherDiaFechado";
import PerguntaFechaAgora from "./PerguntaFechaAgora";
import RespostaDosDias from "./RespostaDosDias";
import { trazerParaATela } from "./trazerParaATela";
import "./DiasFechados.css";

/** Quantos feriados ficam à vista: enche as linhas com três no computador e dois no celular. */
const QUANTOS_FERIADOS = 6;

/**
 * Os dias em que a loja não abre, junto do horário automático, nas Configurações do
 * computador e do celular (rodada 321).
 *
 * Intuitivo porque a pergunta que a pessoa tem ("e no Natal?") já está respondida com um
 * botão: os próximos feriados aparecem pelo nome, e um toque marca. Só pergunta antes
 * quando é hoje e o delivery está aberto, porque aí ele fecha na hora. A lista do que vem
 * pela frente fica em cima, em palavras, e o dia que passou sai sozinho. O que a loja
 * ainda precisa fazer (falar com quem já agendou para o dia) aparece na própria linha,
 * com o caminho. E o recado de cada toque aparece onde a pessoa tocou, porque quem marca
 * pela data já não está vendo a lista. O feriado marcado sai da grade e o seguinte vem
 * para o lugar dele: tocar duas vezes no mesmo ponto marca um só (useToqueDobrado).
 *
 * @param {object} props
 * @param {object} props.config a linha de config_delivery que a tela leu
 * @param {(mudar: (config: object) => object) => void} props.onMudarConfig o setConfig dela
 * @param {string} [props.className] a moldura do cartão de cada tela
 */
export default function DiasFechados({ config: daTela, onMudarConfig, className = "" }) {
  const idTitulo = useId();
  const central = useCentralPedidosDelivery();
  const { hoje, config, periodos, salvando, recado, dispensarRecado, pedidos, conferencia, marcar, tirar } = useDiasFechados({ config: daTela, onMudarConfig });
  const { assentando, anotar, dobrado } = useToqueDobrado(salvando);
  const noAutomatico = podeLigarAgendamento(config?.horario);
  const feriados = proximosFeriados(hoje, config?.dias_fechados, QUANTOS_FERIADOS);
  // Uma pergunta de cada vez no cartão, a do feriado (o dia dele) ou a da data ("data"), e
  // só enquanto é verdade que o delivery está aberto e fecharia.
  const [perguntando, setPerguntando] = useState("");
  const fecha = (periodo) => fechaAgora(config, periodo);
  const tocarNoFeriado = ({ dia }, confirmado = false) => {
    const periodo = { de: dia, ate: dia };
    const perguntar = !confirmado && fecha(periodo);
    setPerguntando(perguntar ? dia : "");
    if (!perguntar) marcar(periodo, "feriados");
  };

  const idDaLinha = (p) => `${idTitulo}-${p.de}`;
  const verNaLista = ({ de, ate }) => {
    const linha = document.getElementById(idDaLinha(periodos.find((p) => p.de <= de && ate <= p.ate) ?? { de }));
    linha?.focus({ preventScroll: true });
    trazerParaATela(linha);
  };
  const resposta = (onde) => recado?.onde === onde && (
    <RespostaDosDias
      recado={recado}
      pedidos={pedidos}
      horario={config.horario}
      conferencia={conferencia}
      salvando={salvando}
      onVerNaLista={() => verNaLista(recado.periodo)}
      onVerPedido={central?.abrirPedido}
    />
  );

  const linhas = periodos.map((p, posicao) => (
    <DiaFechadoLinha
      key={`${p.de} ${p.ate}`}
      id={idDaLinha(p)}
      periodo={p}
      hoje={hoje}
      pedidos={pedidosNoPeriodo(pedidos, p, config.horario)}
      noAutomatico={noAutomatico}
      salvando={salvando}
      onTirar={() => {
        setPerguntando("");
        tirar(p, posicao);
      }}
      onVerPedido={central?.abrirPedido}
    />
  ));
  // O recado de tirar fica no lugar da linha que saiu, ou embaixo da que não saiu.
  const daLinha = typeof recado?.onde === "number" && resposta(recado.onde);
  if (daLinha) linhas.splice(recado.onde + (recado.tipo === "erro" ? 1 : 0), 0, <li key="recado">{daLinha}</li>);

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

  if (semDiasFechados(daTela)) {
    return (
      <section className={`dias-fechados ${className}`} aria-labelledby={idTitulo}>
        {topo}
        <p className="dias-fechados__ajuda">Esta opção fica disponível assim que a atualização do sistema terminar.</p>
      </section>
    );
  }

  return (
    <section className={`dias-fechados ${className}`} aria-labelledby={idTitulo} onClick={anotar}>
      {topo}

      {!noAutomatico && (
        <p className="dias-fechados__manual">
          No controle manual, quem fecha o delivery nesses dias é você. Para ele fechar sozinho, ligue
          Abrir e fechar automaticamente, preencha o horário e toque em Salvar.
        </p>
      )}

      {periodos.length > 0 ? (
        <ul className="dias-fechados__lista">{linhas}</ul>
      ) : (
        <>
          {daLinha}
          <p className="dias-fechados__vazio">
            Nenhum dia marcado.{noAutomatico && " O delivery abre em todos os dias de atendimento."}
          </p>
        </>
      )}

      {periodos.length > 0 && (
        <ConferenciaDosPedidos {...conferencia} para="os dias marcados" tem={periodos.some((p) => pedidosNoPeriodo(pedidos, p, config.horario).length > 0)} salvando={salvando} papel="alert" />
      )}

      <div>
        <div className="dias-fechados__rotulo">Próximos feriados</div>
        <div className="dias-fechados__feriados">
          {feriados.map((f) => (
            <Fragment key={f.dia}>
              <button
                type="button"
                className="dias-fechados__feriado"
                onClick={(e) => dobrado(e) || tocarNoFeriado(f)}
                disabled={salvando || assentando}
                aria-label={`Marcar ${f.nome}, ${diaPorExtenso(f.dia, hoje)}`}
              >
                <LuPlus aria-hidden="true" />
                <span>
                  <strong>{f.nome}</strong>
                  <span className="dias-fechados__data">{diaPorExtenso(f.dia, hoje)}</span>
                </span>
              </button>
              {perguntando === f.dia && fecha({ de: f.dia, ate: f.dia }) && (
                <PerguntaFechaAgora salvando={salvando} onSim={() => tocarNoFeriado(f, true)} onNao={() => setPerguntando("")} />
              )}
            </Fragment>
          ))}
        </div>
        {resposta("feriados")}
        <p className="dias-fechados__ajuda">Feriado da cidade ou do estado não aparece aqui: escolha a data.</p>
      </div>

      <EscolherDiaFechado
        hoje={hoje}
        salvando={salvando}
        fechaAgora={fecha}
        onMarcar={(p) => marcar(p, "data")}
        perguntando={perguntando === "data"}
        onPerguntar={(sim) => setPerguntando((qual) => (sim ? "data" : qual === "data" ? "" : qual))}
        resposta={resposta("data")}
        onDispensar={dispensarRecado}
      />

      {temNoiteQueVira(config?.horario) && (
        <p className="dias-fechados__ajuda">
          A noite da véspera continua até a hora de fechar, mesmo depois da meia-noite.
        </p>
      )}
    </section>
  );
}
