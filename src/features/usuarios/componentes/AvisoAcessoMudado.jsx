import { LuShieldAlert } from "react-icons/lu";
import "./AvisoAcessoMudado.css";

/**
 * O aviso de que o cargo ou o acesso de quem está logado mudou (rodada 300).
 *
 * Quem desenha é a sessão, por fora das rotas: a tela de onde a pessoa saiu já
 * foi desmontada quando a rota protegida a manda para outra, e a frase tem de
 * aparecer na tela seguinte, seja ela a primeira que o cargo novo abre, seja o
 * login (o cadastro desligado). Fica até a pessoa tocar em Entendi; não some
 * sozinho, porque quem estava atendendo pode não ter olhado para a tela.
 *
 * Por que é intuitivo: uma frase diz o que aconteceu, com o nome do cargo novo,
 * e explica por que o menu e a tela mudaram; o único botão só tira o aviso.
 */
export default function AvisoAcessoMudado({ mensagem, onFechar }) {
  if (!mensagem) return null;
  return (
    <div className="aviso-acesso" role="alert">
      <LuShieldAlert size={20} className="aviso-acesso__icone" aria-hidden="true" />
      <span className="aviso-acesso__texto">{mensagem}</span>
      <button type="button" className="aviso-acesso__btn" onClick={onFechar}>Entendi</button>
    </div>
  );
}
