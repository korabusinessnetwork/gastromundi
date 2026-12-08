import { LuDelete } from "react-icons/lu";
import { aplicarTecla } from "@/features/pdv/regras/dinheiroRapido";
import "./TecladoNumerico.css";

const TECLAS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "apagar"];

/**
 * Teclado numérico de toque do caixa (design system: NumericKeypad, 64px).
 * Os dígitos entram pela direita, em centavos: 5, 0, 0, 0 dá R$ 50,00.
 * Só aparece em tela de toque; no computador o teclado físico já resolve.
 */
export default function TecladoNumerico({ valor, onMudar }) {
  const centavos = Math.round((Number(valor) || 0) * 100);
  const tocar = (tecla) => onMudar(aplicarTecla(centavos, tecla) / 100);
  return (
    <div className="teclado-numerico" role="group" aria-label="Teclado numérico do valor recebido">
      {TECLAS.map((tecla) => (
        <button
          key={tecla}
          type="button"
          onClick={() => tocar(tecla)}
          aria-label={tecla === "apagar" ? "Apagar último número" : undefined}
          className={`teclado-numerico__tecla${tecla === "apagar" ? " teclado-numerico__tecla--apagar" : ""}`}
        >
          {tecla === "apagar" ? <LuDelete size={24} aria-hidden="true" /> : tecla}
        </button>
      ))}
    </div>
  );
}
