import Manuais from "../componentes/Manuais";
import "./PaginaDosManuais.css";

/**
 * A página dos Manuais no computador (/app/manuais, rodada 341): a mesma para toda a equipe,
 * cada um com os do cargo dele. É a única tela do app que pede só o login, então aqui não
 * entra mais nada além dos manuais.
 */
export default function PaginaDosManuais() {
  return (
    <div className="pagina-dos-manuais">
      <Manuais />
    </div>
  );
}
