import { LuTriangleAlert, LuLogOut, LuHeadset } from "react-icons/lu";
import { useSessao } from "@/context/AppContext";
import { ehGerencia } from "@/constants/roles";
import RecargaAssinatura from "@/features/configuracoes/desktop/RecargaAssinatura";
import "./AssinaturaBloqueada.css";

/**
 * Tela cheia de bloqueio por mensalidade atrasada — Fase 5 (ADR-006 §4,
 * decisão do founder: bloqueio TOTAL). `PrivateRoute` renderiza isto no
 * lugar de QUALQUER rota quando `assinatura.status === 'bloqueado'`.
 *
 * É só cortesia de UX: a fonte de verdade do bloqueio é o Postgres
 * (RLS via `assinatura_ativa`/`assinatura_atual_ativa`,
 * `supabase/migrations/20260720_assinatura_enforcement.sql`) — mesmo
 * que essa tela falhasse em aparecer, nenhuma leitura/escrita
 * operacional passaria no banco.
 *
 * A tela NUNCA pode ser um beco sem saída (Princípio nº1). Antes ela
 * mostrava só o aviso: quem caísse aqui — com razão ou por engano — não
 * tinha nem como sair da conta nem como falar com o suporte, e no
 * relatório de testes isso apareceu como "tela travada sem botão
 * nenhum". Por isso as três saídas abaixo: sair, tentar de novo e falar
 * com o suporte.
 *
 * Pedido do dono (2026-12-12): a tela de pagamento fica aberta no bloqueio.
 * Quem paga (admin e gerente, a mesma regra da função assinatura-recarga)
 * compra os dias aqui mesmo, sem passar pelo suporte; quando o pagamento
 * confirma, a tela recarrega e o sistema volta. Os outros papéis leem quem
 * pode pagar. A compra vai pela função do servidor, que não depende da RLS
 * travada pelo bloqueio.
 */
export default function AssinaturaBloqueada() {
  const { logout, currentUser } = useSessao();
  const contatoUrl = import.meta.env.VITE_CONTATO_URL || "";
  const podePagar = ehGerencia(currentUser);

  return (
    <div className="assinatura-bloqueada">
      <div className="assinatura-bloqueada__icone">
        <LuTriangleAlert size={32} />
      </div>
      <div className="assinatura-bloqueada__titulo">
        Sua mensalidade está atrasada
      </div>
      <div className="assinatura-bloqueada__texto">
        O acesso ao sistema fica suspenso até o pagamento ser confirmado.
        {podePagar
          ? " Compre mais dias abaixo e o sistema volta assim que o pagamento cair."
          : " Peça ao dono ou ao gerente para entrar e pagar. O sistema volta assim que o pagamento cair."}
      </div>

      {podePagar ? (
        <div className="assinatura-bloqueada__pagamento">
          <RecargaAssinatura aoFicarEmDia={() => window.location.reload()} />
        </div>
      ) : null}

      <div className="assinatura-bloqueada__acoes">
        {contatoUrl ? (
          <a
            className="assinatura-bloqueada__botao assinatura-bloqueada__botao--primario"
            href={contatoUrl}
            target="_blank"
            rel="noreferrer"
          >
            <LuHeadset size={18} /> Falar com o suporte
          </a>
        ) : null}
        <button
          type="button"
          className="assinatura-bloqueada__botao"
          onClick={() => window.location.reload()}
        >
          Já paguei, verificar de novo
        </button>
        <button
          type="button"
          className="assinatura-bloqueada__botao"
          onClick={() => { logout?.(); }}
        >
          <LuLogOut size={18} /> Sair
        </button>
      </div>

      {!contatoUrl ? (
        <div className="assinatura-bloqueada__rodape">
          Dúvida sobre o pagamento? Fale com o suporte do seu estabelecimento.
        </div>
      ) : null}
    </div>
  );
}
