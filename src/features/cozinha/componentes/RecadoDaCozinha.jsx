import { LuCheck, LuTriangleAlert, LuX } from "react-icons/lu";
import "./RecadoDaCozinha.css";

/**
 * O que aconteceu com o último toque na cozinha. O sucesso some sozinho e a
 * falha fica até alguém agir; o X tira os dois da frente, porque no celular o
 * recado fica por cima da lista.
 */
export default function RecadoDaCozinha({ texto, falhou, onFechar }) {
  const Icone = falhou ? LuTriangleAlert : LuCheck;
  return (
    <div className={`recado-cozinha recado-cozinha--${falhou ? "erro" : "ok"}`}>
      <p className="recado-cozinha__texto" role={falhou ? "alert" : "status"}>
        <Icone aria-hidden="true" /> <span>{texto}</span>
      </p>
      <button type="button" className="recado-cozinha__fechar" onClick={onFechar} aria-label="Fechar aviso">
        <LuX aria-hidden="true" />
      </button>
    </div>
  );
}
