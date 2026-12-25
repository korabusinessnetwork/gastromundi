import { useId, useState } from "react";
import { periodoEscolhido, textoDoPeriodo } from "@/features/delivery/regras/diasFechados";

const VAZIO = { de: "", ate: "" };

/**
 * A data escolhida à mão, para o feriado da cidade, a folga ou as férias. Fechado, é um
 * botão. O segundo campo só serve a quem fecha mais de um dia, e diz isso. O botão de
 * marcar escreve o que vai acontecer, então a data trocada se vê antes de gravar.
 *
 * @param {object} props
 * @param {string} props.hoje "AAAA-MM-DD"
 * @param {boolean} props.salvando
 * @param {(periodo: {de: string, ate: string}) => Promise<boolean>} props.onMarcar
 *   verdadeiro quando gravou
 */
export default function EscolherDiaFechado({ hoje, salvando, onMarcar }) {
  const id = useId();
  const [aberto, setAberto] = useState(false);
  const [datas, setDatas] = useState(VAZIO);
  const { periodo, erro } = periodoEscolhido(datas, hoje);

  if (!aberto) {
    return (
      <button type="button" className="dias-fechados__botao dias-fechados__abrir" onClick={() => setAberto(true)} disabled={salvando}>
        Escolher outra data
      </button>
    );
  }

  const fechar = () => {
    setAberto(false);
    setDatas(VAZIO);
  };
  const marcar = async (e) => {
    e.preventDefault();
    if (periodo && (await onMarcar(periodo))) fechar();
  };

  return (
    <form className="dias-fechados__form" onSubmit={marcar}>
      <div className="dias-fechados__campos">
        <label className="dias-fechados__campo" htmlFor={`${id}-de`}>
          <span>Primeiro dia</span>
          <input
            id={`${id}-de`}
            type="date"
            min={hoje}
            value={datas.de}
            disabled={salvando}
            onChange={(e) => setDatas((d) => ({ ...d, de: e.target.value }))}
          />
        </label>
        <label className="dias-fechados__campo" htmlFor={`${id}-ate`}>
          <span>Último dia (só se for mais de um)</span>
          <input
            id={`${id}-ate`}
            type="date"
            min={datas.de || hoje}
            value={datas.ate}
            disabled={salvando}
            onChange={(e) => setDatas((d) => ({ ...d, ate: e.target.value }))}
          />
        </label>
      </div>
      {erro && <p className="dias-fechados__recado dias-fechados__recado--erro" role="alert">{erro}</p>}
      <div className="dias-fechados__acoes">
        <button type="submit" className="dias-fechados__botao dias-fechados__botao--principal" disabled={!periodo || salvando}>
          {salvando ? "Salvando…" : periodo ? `Marcar ${textoDoPeriodo(periodo, hoje)}` : "Escolha o dia"}
        </button>
        <button type="button" className="dias-fechados__botao" onClick={fechar} disabled={salvando}>
          Desistir
        </button>
      </div>
    </form>
  );
}
