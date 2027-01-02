import { Link } from "react-router-dom";
import { LuCalendarClock } from "react-icons/lu";
import C from "@/constants/colors";
import { varColor } from "@/lib/tema";
import { OPCOES_DE_DIAS, cabeAlgumHorario, podeLigarAgendamento } from "@/features/delivery/regras/agendamento";
import { semDiasFechados } from "@/features/delivery/regras/diasFechados";
import LimitePorHorario from "./LimitePorHorario";
import "./AgendamentoDaLoja.css";

/**
 * A chave "Agendar com a loja fechada", na aba Entrega (rodada 300). Uma coluna
 * só guarda as duas respostas: agendar_dias nulo é desligado, e 1, 3 ou 7 é até
 * quando o cliente pode marcar. Ligada, pergunta também quantos pedidos cabem no
 * mesmo horário e diz onde se marcam os dias em que a loja não abre (rodada 321).
 *
 * Intuitivo porque a chave não deixa errar: sem o horário automático preenchido
 * (é dele que saem os horários do cliente) ela não liga, diz o que falta e leva
 * até lá, ou diz a quem pedir quando a pessoa não abre as Configurações. Ligada,
 * já vale com o prazo mais curto, e os outros ficam à vista.
 *
 * Quem só confere (`readOnly`, quem não é da gerência) não lê o que não pode
 * fazer: nada de desligar antes do feriado nem de diminuir o preparo, e o
 * horário vazio diz que quem preenche é a gerência, sem o atalho: a aba Delivery
 * das Configurações só aparece para a gerência, e o atalho levava o caixa à aba
 * Geral, sem o horário (reteste 3 pela tela da rodada 298).
 *
 * @param {object} props
 * @param {object} props.config a linha de config_delivery que a aba leu
 * @param {boolean} props.readOnly quem não é da gerência: só confere
 * @param {boolean} props.podeConfigurar a pessoa abre as Configurações, onde fica o horário
 * @param {boolean} props.semColuna o banco ainda sem a 20270420
 * @param {(campos: object) => void} props.onSalvar grava só os campos recebidos
 */
export default function AgendamentoDaLoja({ config, readOnly, podeConfigurar, semColuna, onSalvar }) {
  const ligado = OPCOES_DE_DIAS.some((o) => o.dias === config.agendar_dias);
  const temHorario = podeLigarAgendamento(config.horario);
  const parado = ligado && !temHorario;
  const semEspaco = ligado && temHorario && !cabeAlgumHorario(config.horario, config.tempo_preparo_min);

  return (
    <div className="delivery-view__retirada">
      <label className="delivery-view__switch">
        <span>
          <span className="delivery-view__entrega-titulo">
            <LuCalendarClock size={16} color={varColor(C.accent)} /> Agendar com a loja fechada
          </span>
          <span className="delivery-view__hint delivery-view__retirada-hint">
            O cliente que entra no cardápio com a loja fechada escolhe o dia e o horário
            e deixa o pedido feito. Ele espera em <strong>Agendados</strong> e só vai para a
            cozinha quando alguém tocar em Começar o preparo.
          </span>
        </span>
        <span className="delivery-view__toggle">
          <input
            type="checkbox"
            checked={ligado}
            // Sem o horário não liga, mas o que já estava ligado dá para desligar.
            disabled={readOnly || semColuna || (!temHorario && !ligado)}
            title={readOnly ? "Só a gerência muda esta chave." : undefined}
            onChange={(e) => onSalvar({ agendar_dias: e.target.checked ? OPCOES_DE_DIAS[0].dias : null })}
          />
          <span className="delivery-view__toggle-trilho" aria-hidden="true">
            <span className="delivery-view__toggle-botao" />
          </span>
        </span>
      </label>

      {semColuna ? (
        <div className="delivery-view__hint">
          Esta opção fica disponível assim que a atualização do sistema terminar.
        </div>
      ) : (
        <>
          {!temHorario && (
            <div className="agendamento-loja__falta" role={parado ? "alert" : undefined}>
              <span className={`delivery-view__hint${parado ? " delivery-view__hint--erro" : ""}`}>
                {parado
                  ? "Parado: sem o horário automático preenchido, o cliente não consegue agendar."
                  : readOnly
                    ? "A chave só liga com o horário de funcionamento preenchido e a abertura automática ligada. É de lá que saem os horários que o cliente pode escolher."
                    : "Antes, preencha o horário de funcionamento e ligue a abertura automática. É de lá que saem os horários que o cliente pode escolher."}
              </span>
              {readOnly ? (
                <strong className="delivery-view__hint">
                  A gerência precisa preencher o horário em Configurações, Delivery.
                </strong>
              ) : podeConfigurar ? (
                <Link className="delivery-view__btn delivery-view__btn--sm delivery-view__btn--primario agendamento-loja__ir" to="/app/configuracoes?aba=delivery">
                  Preencher o horário
                </Link>
              ) : (
                <strong className="delivery-view__hint">
                  Peça ao administrador para preencher o horário em Configurações, Delivery.
                </strong>
              )}
            </div>
          )}

          {/* O computador na versão antiga conta o agendado e não o mostra. */}
          {temHorario && !ligado && !readOnly && (
            <div className="delivery-view__hint">
              Antes de ligar, toque em Atualizar nos outros computadores que mostrarem o aviso de versão nova.
            </div>
          )}

          {ligado && (
            <div role="group" aria-label="Até quando o cliente pode agendar">
              <div className="delivery-view__label">Até quando o cliente pode agendar?</div>
              <div className="agendamento-loja__prazos">
                {OPCOES_DE_DIAS.map((o) => (
                  <button
                    key={o.dias}
                    type="button"
                    disabled={readOnly}
                    title={readOnly ? "Só a gerência muda esta escolha." : undefined}
                    aria-pressed={config.agendar_dias === o.dias}
                    onClick={() => { if (config.agendar_dias !== o.dias) onSalvar({ agendar_dias: o.dias }); }}
                    className={`delivery-view__btn delivery-view__btn--sm delivery-view__entrega-modo${config.agendar_dias === o.dias ? " delivery-view__entrega-modo--ativo" : ""}`}
                  >
                    {o.rotulo}
                  </button>
                ))}
              </div>
            </div>
          )}

          {ligado && (
            <LimitePorHorario limite={config.agendar_limite} readOnly={readOnly} onSalvar={onSalvar} />
          )}

          {semEspaco && (
            <div className="delivery-view__hint delivery-view__hint--erro" role="alert">
              Nenhum horário cabe: o tempo de preparo, {config.tempo_preparo_min} min, é maior que o tempo em
              que a loja fica aberta.{" "}
              {readOnly ? "A gerência precisa diminuir o preparo ou aumentar o horário." : "Diminua o preparo ou aumente o horário."}
            </div>
          )}

          {ligado && !parado && (
            <>
              <div className="delivery-view__hint">
                Na hora de começar, o sistema avisa com som, em qualquer tela. Deixe o sistema aberto em
                pelo menos um aparelho, com o login do caixa ou da gerência.
              </div>
              {!readOnly && (semDiasFechados(config) ? (
                <div className="delivery-view__hint">
                  Vai fechar em um feriado? Desligue esta chave antes, para ninguém agendar para esse dia.
                </div>
              ) : (
                <div className="agendamento-loja__falta">
                  <span className="delivery-view__hint">
                    Vai fechar em um feriado, ou tirar férias?{" "}
                    {podeConfigurar
                      ? "Marque os dias, e ninguém agenda para eles."
                      : "Peça ao administrador para marcar os dias em Configurações, Delivery, e ninguém agenda para eles."}
                  </span>
                  {podeConfigurar && (
                    <Link className="delivery-view__btn delivery-view__btn--sm delivery-view__btn--secundario agendamento-loja__ir" to="/app/configuracoes?aba=delivery">
                      Marcar os dias
                    </Link>
                  )}
                </div>
              ))}
            </>
          )}
        </>
      )}
    </div>
  );
}
