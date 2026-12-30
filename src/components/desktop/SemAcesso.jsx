import { LuLock, LuLogOut } from "react-icons/lu";
import { useSessao } from "@/context/AppContext";
import "./SemAcesso.css";

/**
 * Tela exibida quando o usuário está autenticado mas não tem permissão para
 * NENHUMA rota de destino (caso raro: override de funcionário removeu tudo).
 * Aparece no lugar de redirecionar — é o que quebra o laço de redirecionamento
 * quando não há "casa" acessível (rotaInicialPermitida === null).
 *
 * Nunca uma tela quebrada nem um erro técnico (princípio nº 1, CLAUDE.md):
 * mensagem humana orientando a falar com o responsável. White-label (decisão
 * 017) — só tokens de tema, nada de marca hardcoded.
 *
 * O Sair é daqui porque no endereço do Palm não há menu em volta: sem ele, quem não
 * tem tela nenhuma ficava preso, e outra pessoa não conseguia entrar no aparelho
 * (integração da rodada 319).
 */
export default function SemAcesso() {
  const { logout } = useSessao();
  return (
    <div className="sem-acesso">
      <div className="sem-acesso__icone">
        <LuLock size={28} />
      </div>
      <div className="sem-acesso__titulo">
        Você ainda não tem acesso a nenhuma tela
      </div>
      <div className="sem-acesso__texto">
        Peça ao responsável pelo estabelecimento para liberar suas permissões.
      </div>
      <button type="button" className="sem-acesso__sair" onClick={() => { logout?.(); }}>
        <LuLogOut size={18} aria-hidden="true" /> Sair
      </button>
    </div>
  );
}
