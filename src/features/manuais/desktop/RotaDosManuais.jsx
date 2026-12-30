import { useSessao } from "@/context/AppContext";
import PrivateRoute from "@/routes/PrivateRoute";
import { abreOsManuais } from "../regras/cargosDoManual";

/**
 * A rota dos Manuais (rodada 341): pede só o login, para toda a equipe. Quem não tem os
 * manuais (nenhuma tela liberada, ou um cargo que o sistema não conhece) cai na conferência
 * de sempre da rota protegida, com uma permissão que ninguém tem: ela mostra que ainda não há
 * acesso, ou leva à tela inicial da pessoa, sem voltas. O login e a assinatura bloqueada são
 * conferidos por ela nos dois casos.
 */
export default function RotaDosManuais({ children }) {
  const { currentUser, moduloHabilitado } = useSessao();
  return (
    <PrivateRoute requiredPermission={abreOsManuais(currentUser, moduloHabilitado) ? undefined : "manuais"}>
      {children}
    </PrivateRoute>
  );
}
