import { LuCircleAlert, LuRefreshCw } from "react-icons/lu";
import "./NaoSalvou.css";

// Por que a mudança não foi salva e o que fazer. Quando outro aparelho mudou a
// mesma coisa, o botão traz a configuração como ficou; até a pessoa tocar nele,
// o que ela editou continua na tela.
export default function NaoSalvou({ aviso, onCarregarDeNovo }) {
  if (!aviso?.mensagem) return null;
  return (
    <div className="nao-salvou" role="alert">
      <LuCircleAlert size={16} className="nao-salvou__icone" aria-hidden="true" />
      <span className="nao-salvou__texto">{aviso.mensagem}</span>
      {aviso.carregarDeNovo && (
        <button type="button" className="nao-salvou__botao" onClick={onCarregarDeNovo}>
          <LuRefreshCw size={16} aria-hidden="true" /> Carregar de novo
        </button>
      )}
    </div>
  );
}
