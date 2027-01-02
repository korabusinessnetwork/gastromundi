import { useEffect, useState } from "react";
import { useSessao } from "@/context/AppContext";
import PrivateRoute from "./PrivateRoute";
import { relatorioLiberadoPara, encerrarLiberacaoDoRelatorio } from "./liberacaoDoRelatorio";

/**
 * A rota do Relatório: a mesma conferência das outras telas (`PrivateRoute`),
 * mais a liberação pela senha de um gerente (rodada 280, TD068 item 2).
 *
 * A liberação é lida uma vez, ao entrar, e guardada com a pessoa que entrou; em
 * seguida é gasta. Assim ela vale só para esta visita: sair do Relatório
 * desmonta a rota, e voltar pede a senha de novo. O modo estrito do React monta,
 * desmonta e monta de novo; a visita continua porque o que vale é o que foi lido
 * na entrada, e não o que sobrou anotado. Trocar de login com a tela aberta fecha
 * o Relatório para quem entrou.
 *
 * Componente próprio, e não o `PrivateRoute` com mais uma opção, de propósito: o
 * React reaproveita um componente do mesmo tipo entre rotas vizinhas, e a
 * liberação de uma visita iria junto para a tela seguinte.
 */
export default function RotaDoRelatorio({ children, requiredPermission, ...resto }) {
  const { currentUser } = useSessao();
  const [liberadoPara] = useState(() => (relatorioLiberadoPara(currentUser?.id) ? currentUser.id : null));
  useEffect(() => { encerrarLiberacaoDoRelatorio(); }, []);

  const liberado = liberadoPara != null && liberadoPara === currentUser?.id;
  return (
    <PrivateRoute {...resto} requiredPermission={liberado ? undefined : requiredPermission}>
      {children}
    </PrivateRoute>
  );
}
