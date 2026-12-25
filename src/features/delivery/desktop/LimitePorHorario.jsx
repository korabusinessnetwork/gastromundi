import { OPCOES_DE_LIMITE } from "@/features/delivery/regras/agendamento";

const pedidos = (n) => `${n} ${n === 1 ? "pedido" : "pedidos"}`;

/**
 * Quantos pedidos agendados cabem no mesmo horário (rodada 311), dentro da chave
 * "Agendar com a loja fechada". O estilo é o dos prazos da mesma chave.
 *
 * Intuitivo porque é a pergunta que a cozinha faz, com os números prontos, e a frase
 * embaixo diz o que o cliente vai ver com a escolha feita.
 *
 * @param {object} props
 * @param {number|null|undefined} props.limite agendar_limite; indefinido com o banco
 *   ainda sem a 20270502
 * @param {boolean} props.readOnly
 * @param {(campos: object) => void} props.onSalvar grava só os campos recebidos
 */
export default function LimitePorHorario({ limite, readOnly, onSalvar }) {
  const semColuna = limite === undefined;
  return (
    <div role="group" aria-label="Quantos pedidos você aceita no mesmo horário?">
      <div className="delivery-view__label">Quantos pedidos você aceita no mesmo horário?</div>
      {semColuna ? (
        <div className="delivery-view__hint">Esta opção fica disponível assim que a atualização do sistema terminar.</div>
      ) : (
        <>
          <div className="agendamento-loja__prazos">
            {[null, ...OPCOES_DE_LIMITE].map((n) => (
              <button
                key={n ?? "sem"}
                type="button"
                disabled={readOnly}
                aria-pressed={limite === n}
                aria-label={n === null ? undefined : pedidos(n)}
                onClick={() => { if (limite !== n) onSalvar({ agendar_limite: n }); }}
                className={`delivery-view__btn delivery-view__btn--sm delivery-view__entrega-modo agendamento-loja__limite${limite === n ? " delivery-view__entrega-modo--ativo" : ""}`}
              >
                {n ?? "Sem limite"}
              </button>
            ))}
          </div>
          <div className="delivery-view__hint agendamento-loja__nota">
            {limite === null
              ? "Vários clientes podem marcar o mesmo horário."
              : `Com ${pedidos(limite)} ${limite === 1 ? "marcado" : "marcados"}, o horário aparece como lotado e o cliente escolhe outro. Pedido cancelado libera a vaga.`}
          </div>
        </>
      )}
    </div>
  );
}
