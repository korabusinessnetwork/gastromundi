import { lazy, Suspense } from "react";

// A página do QR Code da mesa (rodada 301). Lazy: só quem aponta a câmera baixa.
const MesaPage = lazy(() => import("@/pages/mesa/MesaPage"));

/**
 * Fora do `PrivateRoute` de propósito, como o cardápio do delivery: quem abre é o
 * cliente na mesa. A segurança está nas funções do banco, que só atendem o código.
 * Página nova aberta a visitante entra também em `paginaSemLogin`.
 */
export const rotaMesaPublica = {
  path: "/mesa/:codigo",
  element: <Suspense fallback={null}><MesaPage /></Suspense>,
};
