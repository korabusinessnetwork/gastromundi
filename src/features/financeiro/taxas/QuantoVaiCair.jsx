import { LuCalendarClock } from "react-icons/lu";
import { listaEmFrase } from "@/features/financeiro/regras/taxas";
import { formatarReais } from "@/lib/dinheiro";
import { rotuloDiaBR } from "@/utils/datas";
import { rotuloMetodo } from "@/utils/pagamentos";

const ROTULOS = { hoje: "Hoje", amanha: "Amanhã", semana: "Próximos 7 dias", depois: "Depois" };

/**
 * O que já foi vendido e ainda não caiu na conta, já sem a taxa, por dia. Olha
 * todas as vendas, e não só as do período da tela: a pergunta é sobre daqui para a
 * frente.
 */
export default function QuantoVaiCair({ vaiCair, rotulos }) {
  const { total, grupos, ultimoDia, foraDaConta } = vaiCair;
  const rotuloDoGrupo = ({ chave, valor }) => (chave === "depois" && valor > 0 ? `Depois, até ${rotuloDiaBR(ultimoDia)}` : ROTULOS[chave]);

  return (
    <section className="taxas-fin__bloco" aria-label="Quanto ainda vai cair (estimativa)">
      <div className="taxas-fin__topo">
        <LuCalendarClock aria-hidden="true" />
        <span className="taxas-fin__titulo">Quanto ainda vai cair (estimativa)</span>
        <strong className="taxas-fin__total">{formatarReais(total)}</strong>
      </div>
      <dl className="taxas-fin__dias">
        {grupos.map((g) => (
          <div key={g.chave}><dt>{rotuloDoGrupo(g)}</dt><dd>{formatarReais(g.valor)}</dd></div>
        ))}
      </dl>
      {foraDaConta.length > 0 && (
        <p className="taxas-fin__nota">
          Fora desta conta, por não ter prazo cadastrado: {listaEmFrase(foraDaConta.map((f) => (
            `${rotuloMetodo(f.metodo, rotulos)}${f.valeDesde ? ` de antes de ${rotuloDiaBR(f.valeDesde)}` : ""}`
          )))}.
        </p>
      )}
      <p className="taxas-fin__nota">
        De tudo o que já foi vendido, sem a taxa. Conta em dias corridos: fim de semana, feriado e antecipação podem mudar o
        dia. É só uma previsão, não entra no saldo nem nas contas a receber.
      </p>
    </section>
  );
}
