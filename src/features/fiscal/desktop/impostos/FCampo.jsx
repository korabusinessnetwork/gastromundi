import FLabel from "./FLabel";

/** Rótulo, campo, dica e o erro embaixo do campo (janela de impostos). */
export default function FCampo({ id, rotulo, obrigatorio = false, dica, erro, children }) {
  return (
    <div className="impostos-admin__campo">
      <FLabel htmlFor={id}>{rotulo}{obrigatorio && <span className="impostos-admin__obrigatorio"> (obrigatório)</span>}</FLabel>
      {children}
      {dica && !erro && <div className="impostos-admin__aviso-ajuda">{dica}</div>}
      {erro && <div className="impostos-admin__erro-campo">{erro}</div>}
    </div>
  );
}
