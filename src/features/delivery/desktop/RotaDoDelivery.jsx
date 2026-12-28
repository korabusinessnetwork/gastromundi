import { useSessao } from "@/context/AppContext";
import PrivateRoute from "@/routes/PrivateRoute";
import { acessoAoDelivery } from "@/features/delivery/regras/acessoAoDelivery";

/**
 * A rota do Delivery (rodada 291): a mesma conferência das outras telas
 * (`PrivateRoute`), com a regra única do delivery no lugar da permissão de
 * produtos. Quem a regra deixa abrir a tela (o caixa, pela aba Pedidos; quem
 * tem produtos, pela configuração) entra; os outros caem na permissão da rota,
 * que os leva para a tela deles. O módulo do plano continua conferido pelo
 * `PrivateRoute`, com o convite do plano para quem tem o cargo.
 */
export default function RotaDoDelivery({ children, requiredPermission, ...resto }) {
  const { currentUser, moduloHabilitado } = useSessao();
  const entra = acessoAoDelivery(currentUser, moduloHabilitado).abrirTela;
  return (
    <PrivateRoute {...resto} requiredPermission={entra ? undefined : requiredPermission}>
      {children}
    </PrivateRoute>
  );
}
