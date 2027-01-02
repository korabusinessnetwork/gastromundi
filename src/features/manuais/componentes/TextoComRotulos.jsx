import { Fragment } from "react";
import { partesComRotulos } from "../regras/leitura";
import "./TextoComRotulos.css";

/**
 * Texto de manual com os rótulos de tela destacados: o nome do botão, da aba
 * ou do campo, escrito entre aspas curvas “assim”, aparece em negrito, com
 * fundo de botão e com as aspas no lugar. As aspas ficam porque são elas que
 * dizem "é o nome escrito na tela", e o texto lido em voz alta continua igual.
 * @param {{ texto: string }} props
 */
export default function TextoComRotulos({ texto }) {
  return partesComRotulos(texto).map((parte, i) =>
    parte.tipo === "rotulo" ? (
      <strong key={i} className="manual-rotulo">{`“${parte.valor}”`}</strong>
    ) : (
      <Fragment key={i}>{parte.valor}</Fragment>
    ),
  );
}
