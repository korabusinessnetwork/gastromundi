import "./AvisoFalhaNaCarga.css";

/**
 * Aviso de que parte dos dados não carregou na abertura (rodada 1.3 da
 * revisão de 2026-12, D-13). Antes o erro ia só para o console e a tela abria
 * com lista vazia, como se não houvesse nada cadastrado.
 */
export default function AvisoFalhaNaCarga({ partes = [], aoRecarregar }) {
  if (!partes.length) return null;
  const lista = partes.length === 1
    ? partes[0]
    : `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}`;
  return (
    <div className="aviso-falha-carga" role="alert">
      <span className="aviso-falha-carga__texto">
        Não conseguimos carregar {lista}. O que aparece pode estar incompleto.
      </span>
      <button type="button" className="aviso-falha-carga__botao" onClick={aoRecarregar}>
        Recarregar
      </button>
    </div>
  );
}
