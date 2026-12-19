import { LuTriangleAlert } from "react-icons/lu";
import { useOffline } from "@/context/AppContext";
import VendaGuardada from "./VendaGuardada";
import "./AvisoVendasGuardadas.css";

/**
 * Rodada 210 (TD036, quarta parte): vendas que o banco recusou ao chegar pela
 * fila sem internet e que ficaram guardadas neste aparelho, em vez de
 * descartadas, porque o dinheiro já foi recebido (decisão do dono). O caso
 * esperado é a venda com desconto de uma aba aberta antes da atualização, que
 * chega sem a autorização registrada. Ela não entra no caixa até um gerente
 * conferir e digitar a senha aqui.
 *
 * Fica fixo no canto, por cima de qualquer tela, enquanto houver venda
 * guardada: é dinheiro recebido fora do caixa, e quem está no balcão precisa
 * ver e chamar o gerente.
 */
export default function AvisoVendasGuardadas({ aoLiberar }) {
  const { vendasGuardadas } = useOffline();
  if (!vendasGuardadas?.length) return null;
  const n = vendasGuardadas.length;

  return (
    <section className="aviso-vendas-guardadas" aria-label="Vendas guardadas neste aparelho">
      <div className="aviso-vendas-guardadas__titulo">
        <LuTriangleAlert size={18} aria-hidden="true" />
        {n === 1 ? "Uma venda está guardada neste aparelho" : `${n} vendas estão guardadas neste aparelho`}
      </div>
      <p className="aviso-vendas-guardadas__texto">
        O dinheiro já foi recebido, mas a venda ainda não entrou no caixa. Chame um gerente ou admin para conferir.
      </p>
      <ul className="aviso-vendas-guardadas__lista">
        {vendasGuardadas.map((venda) => (
          <VendaGuardada key={venda.uid} venda={venda} aoLiberar={aoLiberar} />
        ))}
      </ul>
    </section>
  );
}
