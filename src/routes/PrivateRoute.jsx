import { Navigate, useLocation } from "react-router-dom";
import { useSessao } from "@/context/AppContext";
import { assinaturaPermiteOperacao } from "@/features/assinatura/dados/assinatura";
import { rotaInicialPermitida } from "@/features/sessao/regras/navegacaoInicial";
import UpgradeNecessario from "@/components/desktop/UpgradeNecessario";
import AssinaturaBloqueada from "@/components/desktop/AssinaturaBloqueada";
import SemAcesso from "@/components/desktop/SemAcesso";
import ConferindoAcesso from "@/features/sessao/componentes/ConferindoAcesso";

/**
 * PrivateRoute — redireciona para /login se não autenticado.
 * Se `requiredPermission` for passado, também valida o papel do usuário: uma
 * permissão, ou uma lista em que basta uma (rodada 280).
 *
 * Fase 5 (ADR-006 §4, decisão do founder — bloqueio TOTAL): se a
 * assinatura está 'bloqueado', renderiza a tela cheia de aviso ANTES
 * de qualquer checagem de permissão/módulo — cobre toda rota sob
 * PrivateRoute (pdv, produtos, financeiro, /palm etc.) num só lugar.
 * `users` fica de fora do enforcement de RLS justamente para que o
 * login em si funcione e o app chegue até aqui para mostrar o aviso
 * certo, em vez de um erro de autenticação enganoso. Esta tela é só
 * cortesia de UX — a fonte de verdade do bloqueio é o Postgres
 * (RLS via `assinatura_ativa`, `supabase/migrations/20260720_assinatura_enforcement.sql`).
 *
 * `requiredModulo`/`moduloLabel` (ADR-005, gating camada 1): quando o
 * papel permite a rota mas o plano do tenant não inclui o módulo,
 * renderiza um convite a upgrade em vez de redirecionar ou quebrar —
 * cobre quem navega direto pela URL (a Sidebar já esconde/bloqueia,
 * mas a rota é a fonte de verdade da UI).
 */
export default function PrivateRoute({ children, requiredPermission, requiredModulo, moduloLabel }) {
  const { currentUser, moduloHabilitado, assinatura, loading } = useSessao();
  const location = useLocation();

  if (!currentUser) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // Bloqueio só depois do status CONFIRMADO pelo servidor. O status que
  // vem do bootstrap é calculado no navegador (`calcularStatusAssinatura`)
  // a partir da linha lida naquele instante — com o bootstrap em voo, ou
  // com a data/hora da máquina do caixa adiantada, isso mostrava a tela
  // cheia de "mensalidade atrasada" para quem estava em dia (some ao
  // recarregar). `statusConfirmado` só fica true quando
  // `sincronizar_status_assinatura` responde e o AppContext adota a
  // resposta do banco. Enquanto não confirma, o app segue normal — quem
  // realmente barra operação bloqueada é a RLS, não esta tela.
  if (!loading && assinatura?.statusConfirmado && !assinaturaPermiteOperacao(assinatura.status)) {
    return <AssinaturaBloqueada />;
  }

  // Rodada 280: a permissão pode ser uma lista, e basta uma delas (a Gestão
  // abre para quem tem a permissão de alguma seção dela).
  const exigidas = requiredPermission == null ? [] : [].concat(requiredPermission);
  if (exigidas.length && !exigidas.some((p) => currentUser.permissions?.[p])) {
    // Rodada 290 (g17): com a carga do estabelecimento em andamento, a falta
    // da permissão ainda não é certa. As permissões da aba podem ser de antes
    // de o administrador mudar a matriz "Permissões por cargo", e a sessão é
    // relida na abertura. Redirecionar agora tirava quem pode (o caixa com
    // Cadastro de produtos voltava para a Frente de Caixa no F5 do Delivery);
    // mostrar a tela abriria o que talvez não possa. Espera a carga.
    if (loading) return <ConferindoAcesso />;
    // Manda o usuário para a PRIMEIRA rota que ele realmente pode acessar
    // (mesma permissão/módulo da rota de destino), nunca fixo em /app/pdv:
    // um garçom sem 'pdv' era jogado no PDV, que ele também não tinha,
    // gerando laço de redirecionamento infinito. Se não há destino, ou o
    // destino é a própria rota atual, mostra "sem acesso" em vez de redirecionar.
    const destino = rotaInicialPermitida(currentUser.permissions, moduloHabilitado);
    if (!destino || destino === location.pathname) {
      return <SemAcesso />;
    }
    return <Navigate to={destino} replace />;
  }

  if (requiredModulo && !moduloHabilitado?.(requiredModulo)) {
    return <UpgradeNecessario label={moduloLabel ?? "Este recurso"} />;
  }

  return children;
}
