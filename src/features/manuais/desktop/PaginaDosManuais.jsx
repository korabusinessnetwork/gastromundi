import { useLocation } from "react-router-dom";
import Manuais from "../componentes/Manuais";
import "./PaginaDosManuais.css";

/**
 * A página dos Manuais no computador (/app/manuais, rodada 341): a mesma para toda a equipe,
 * cada um com os do cargo dele. É a única tela do app que pede só o login, então aqui não
 * entra mais nada além dos manuais.
 *
 * O toque em "Manuais" no menu com um manual aberto recomeça na lista, como a Frente de Caixa
 * (`usePdv`): o menu abre o endereço de novo, e a chave da visita muda. Ela fica no quadro que
 * rola, para a lista também voltar ao alto.
 */
export default function PaginaDosManuais() {
  const { key } = useLocation();
  return (
    <div key={key} className="pagina-dos-manuais">
      <Manuais />
    </div>
  );
}
