import { useState } from "react";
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
 * Fica fixo no canto, por cima das telas, enquanto houver venda guardada: é
 * dinheiro recebido fora do caixa, e quem está no balcão precisa ver e chamar o
 * gerente. Ajuste 1 da revisão: recolhe num selo com o número de vendas, para
 * não cobrir o cabeçalho o turno inteiro; uma venda nova guardada abre o aviso
 * de novo.
 */
export default function AvisoVendasGuardadas({ aoLiberar }) {
  const { vendasGuardadas } = useOffline();
  // As vendas que estavam no aviso quando ele foi recolhido. Uma que chegue
  // depois abre o aviso de novo.
  const [recolhidoCom, setRecolhidoCom] = useState(null);
  if (!vendasGuardadas?.length) return null;
  const n = vendasGuardadas.length;
  const recolhido = recolhidoCom !== null && vendasGuardadas.every((v) => recolhidoCom.includes(v.uid));

  if (recolhido) {
    return (
      <button
        type="button"
        className="aviso-vendas-guardadas-selo"
        aria-expanded="false"
        onClick={() => setRecolhidoCom(null)}
      >
        <LuTriangleAlert size={18} aria-hidden="true" />
        {n === 1 ? "1 venda guardada" : `${n} vendas guardadas`}
      </button>
    );
  }

  return (
    <section className="aviso-vendas-guardadas" aria-label="Vendas guardadas neste aparelho">
      <div className="aviso-vendas-guardadas__cabecalho">
        <div className="aviso-vendas-guardadas__titulo">
          <LuTriangleAlert size={18} aria-hidden="true" />
          {n === 1 ? "Uma venda está guardada neste aparelho" : `${n} vendas estão guardadas neste aparelho`}
        </div>
        <button
          type="button"
          className="aviso-vendas-guardadas__recolher"
          aria-expanded="true"
          onClick={() => setRecolhidoCom(vendasGuardadas.map((v) => v.uid))}
        >
          Recolher
        </button>
      </div>
      {/* Ajuste 1 da revisão da rodada 212: o cabeçalho diz só o fato. O que
          fazer depende do motivo de cada venda (a senha do gerente, o "Tentar
          de novo", falar com o suporte) e fica nela. Rodada 317: com fiado no
          quadro, o dinheiro não foi todo recebido, e a frase não diz que foi. */}
      <p className="aviso-vendas-guardadas__texto">
        {vendasGuardadas.some((v) => v.fiado > 0)
          ? "A conta já foi fechada, mas a venda ainda não entrou no caixa."
          : "O dinheiro já foi recebido, mas a venda ainda não entrou no caixa."}
      </p>
      <ul className="aviso-vendas-guardadas__lista">
        {vendasGuardadas.map((venda) => (
          <VendaGuardada key={venda.uid} venda={venda} aoLiberar={aoLiberar} />
        ))}
      </ul>
    </section>
  );
}
