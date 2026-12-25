import { useId, useState } from "react";
import { periodoEscolhido, textoDoPeriodo, ultimaDataParaMarcar } from "@/features/delivery/regras/diasFechados";
import PerguntaFechaAgora from "./PerguntaFechaAgora";

const VAZIO = { de: "", ate: "" };

/**
 * A data escolhida à mão, para o feriado da cidade, a folga ou as férias. Fechado, é um
 * botão. O segundo campo só serve a quem fecha mais de um dia, e diz isso. O botão de
 * marcar escreve o que vai acontecer, então a data trocada se vê antes de gravar, e o
 * dia que fecharia o delivery aberto agora pergunta antes.
 *
 * O máximo nos campos não é só o fim do calendário: sem ele, o navegador aceita ano de
 * seis números.
 *
 * @param {object} props
 * @param {string} props.hoje "AAAA-MM-DD"
 * @param {boolean} props.salvando
 * @param {(periodo: {de: string, ate: string}) => boolean} props.fechaAgora
 * @param {(periodo: {de: string, ate: string}) => Promise<boolean>} props.onMarcar
 *   verdadeiro quando gravou
 */
export default function EscolherDiaFechado({ hoje, salvando, fechaAgora, onMarcar }) {
  const id = useId();
  const [aberto, setAberto] = useState(false);
  const [datas, setDatas] = useState(VAZIO);
  const [perguntando, setPerguntando] = useState(false);
  const { periodo, erro } = periodoEscolhido(datas, hoje);
  // O ano digitado com um número a mais fica "0277" no campo, igual ao que ainda está
  // sendo escrito: o botão diz onde olhar, sem acusar quem está no meio da data.
  const anoPelaMetade = Boolean(datas.de) && !periodo && !erro;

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
    setPerguntando(false);
  };
  const mudarData = (campo) => (e) => {
    const { value } = e.target;
    setDatas((d) => ({ ...d, [campo]: value }));
    setPerguntando(false);
  };
  const marcar = async () => {
    setPerguntando(false);
    if (await onMarcar(periodo)) fechar();
  };
  const tocarEmMarcar = (e) => {
    e.preventDefault();
    if (!periodo) return;
    if (fechaAgora(periodo)) setPerguntando(true);
    else marcar();
  };

  return (
    <form className="dias-fechados__form" onSubmit={tocarEmMarcar}>
      <div className="dias-fechados__campos">
        <label className="dias-fechados__campo" htmlFor={`${id}-de`}>
          <span>Primeiro dia</span>
          <input
            id={`${id}-de`}
            type="date"
            min={hoje}
            max={ultimaDataParaMarcar(hoje)}
            value={datas.de}
            disabled={salvando}
            onChange={mudarData("de")}
          />
        </label>
        <label className="dias-fechados__campo" htmlFor={`${id}-ate`}>
          <span>Último dia (só se for mais de um)</span>
          <input
            id={`${id}-ate`}
            type="date"
            min={datas.de || hoje}
            max={ultimaDataParaMarcar(hoje)}
            value={datas.ate}
            disabled={salvando}
            onChange={mudarData("ate")}
          />
        </label>
      </div>
      {erro && <p className="dias-fechados__recado dias-fechados__recado--erro" role="alert">{erro}</p>}
      <div className="dias-fechados__acoes">
        <button type="submit" className="dias-fechados__botao dias-fechados__botao--principal" disabled={!periodo || salvando}>
          {salvando ? "Salvando…" : periodo ? `Marcar ${textoDoPeriodo(periodo, hoje)}` : anoPelaMetade ? "Confira o ano" : "Escolha o dia"}
        </button>
        <button type="button" className="dias-fechados__botao" onClick={fechar} disabled={salvando}>
          Desistir
        </button>
      </div>
      {perguntando && <PerguntaFechaAgora salvando={salvando} onSim={marcar} onNao={() => setPerguntando(false)} />}
    </form>
  );
}
