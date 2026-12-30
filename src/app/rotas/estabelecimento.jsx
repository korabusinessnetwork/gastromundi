import { Navigate } from "react-router-dom";
import PrivateRoute from "@/routes/PrivateRoute";
import RotaDoRelatorio from "@/routes/RotaDoRelatorio";
import InicioApp from "@/routes/InicioApp";
import LoginPage from "@/pages/LoginPage";
import MobilePage from "@/pages/MobilePage";
import DesktopLayout from "@/pages/desktop/DesktopLayout";
import PDVPage from "@/pages/desktop/PDVPage";
import ProdutosPage from "@/pages/desktop/ProdutosPage";
import DeliveryPage from "@/pages/desktop/DeliveryPage";
import RelatorioPage from "@/pages/desktop/RelatorioPage";
import FeedbacksPage from "@/pages/desktop/FeedbacksPage";
import ConfiguracoesPage from "@/pages/desktop/ConfiguracoesPage";
import EstoquePage from "@/pages/desktop/EstoquePage";
import FinanceiroPage from "@/pages/desktop/FinanceiroPage";
import CozinhaPage from "@/pages/desktop/CozinhaPage";
import AdminPage from "@/pages/desktop/AdminPage";
import ClientesPage from "@/pages/desktop/ClientesPage";
import HistoricoNfcePage from "@/pages/desktop/HistoricoNfcePage";
import PainelFiscalPage from "@/pages/desktop/PainelFiscalPage";
import DashboardPage from "@/pages/desktop/DashboardPage";
import MODULOS from "@/constants/modulos";
import { PERMISSOES_DA_GESTAO } from "@/features/admin/desktop/apoio";
import ProvedorPedidosDelivery from "@/app/ProvedorPedidosDelivery";
import RotaDoDelivery from "@/features/delivery/desktop/RotaDoDelivery";
import RotaDosManuais from "@/features/manuais/desktop/RotaDosManuais";
import PaginaDosManuais from "@/features/manuais/desktop/PaginaDosManuais";

/**
 * Uma tela do computador dentro de `/app`: exige a permissão do papel (ou uma de
 * uma lista) e, se a tela for de um módulo do plano, o módulo contratado. `Rota`
 * troca a conferência: o Relatório aceita também a liberação pela senha de um
 * gerente, só naquela visita (rodada 280).
 */
function telaDoApp(path, Pagina, permissao, modulo, moduloLabel, Rota = PrivateRoute) {
  return {
    path,
    element: (
      <Rota requiredPermission={permissao} requiredModulo={modulo} moduloLabel={moduloLabel}>
        <Pagina />
      </Rota>
    ),
  };
}

/**
 * Superfície do estabelecimento: o login, o Palm do garçom e o app do
 * computador, com a gestão completa. Rota desconhecida volta ao login.
 */
export const rotasEstabelecimento = [
  { path: "/login", element: <LoginPage /> },

  // Palm, tirar pedidos. A central de pedidos do delivery envolve a
  // superfície inteira, para o aviso de pedido novo valer em qualquer tela
  // (ela só liga para quem tem acesso ao delivery).
  {
    path: "/palm",
    element: (
      <PrivateRoute requiredPermission="palm">
        <ProvedorPedidosDelivery>
          <MobilePage />
        </ProvedorPedidosDelivery>
      </PrivateRoute>
    ),
  },

  // Computador, gestão completa. Mesma central do delivery: trocar de tela
  // dentro de /app não a desmonta.
  {
    path: "/app",
    element: (
      <PrivateRoute>
        <ProvedorPedidosDelivery>
          <DesktopLayout />
        </ProvedorPedidosDelivery>
      </PrivateRoute>
    ),
    children: [
      { index: true, element: <InicioApp /> },
      telaDoApp("dashboard", DashboardPage, "relatorio", MODULOS.RELATORIOS, "Painel"),
      telaDoApp("pdv", PDVPage, "pdv"),
      telaDoApp("produtos", ProdutosPage, "produtos", MODULOS.CARDAPIO, "Cadastro de Produtos"),
      // Rodada 291: o Delivery abre pela regra do delivery (o caixa entra pela
      // aba Pedidos; a configuração segue com a permissão de produtos).
      telaDoApp("delivery", DeliveryPage, "produtos", MODULOS.DELIVERY, "Delivery", RotaDoDelivery),
      telaDoApp("relatorio", RelatorioPage, "relatorio", MODULOS.RELATORIOS, "Relatórios", RotaDoRelatorio),
      telaDoApp("configuracoes", ConfiguracoesPage, "configuracoes"),
      telaDoApp("estoque", EstoquePage, "estoque", MODULOS.ESTOQUE, "Estoque"),
      telaDoApp("financeiro", FinanceiroPage, "financeiro", MODULOS.FINANCEIRO, "Financeiro"),
      telaDoApp("cozinha", CozinhaPage, "cozinha", MODULOS.COZINHA, "Cozinha"),
      telaDoApp("clientes", ClientesPage, "clientes", MODULOS.CLIENTES, "Clientes"),
      // A Gestão abre para quem tem a permissão de alguma seção dela
      // (Configurações, Financeiro ou Relatórios), e cada seção pede a sua
      // (rodada 280: o Gerente não tinha caminho no menu para o Financeiro e
      // as Notas Emitidas).
      telaDoApp("admin", AdminPage, PERMISSOES_DA_GESTAO),
      // Feedbacks: o que a equipe relatou e o que o cliente avaliou. Mora na
      // Área Admin, com a permissão de Configurações porque é relato interno
      // e o nome do autor vai junto.
      telaDoApp("feedbacks", FeedbacksPage, "configuracoes"),
      // Histórico fiscal: consulta do gestor (reimpressão e cancelamento),
      // fora do fluxo do caixa (Leva 12).
      telaDoApp("notas-fiscais", HistoricoNfcePage, "relatorio"),
      // Configuração fiscal do estabelecimento (CNPJ, série, ambiente),
      // junto das Configurações (Leva 13).
      telaDoApp("fiscal", PainelFiscalPage, "configuracoes"),
      // Manuais, para toda a equipe (rodada 341): o único endereço do app que pede só o
      // login. Cada cargo vê os dele, e nada além dos manuais abre por aqui.
      { path: "manuais", element: <RotaDosManuais><PaginaDosManuais /></RotaDosManuais> },
    ],
  },

  { path: "*", element: <Navigate to="/login" replace /> },
];
