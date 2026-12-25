import { useId, useState } from "react";
import { periodoEscolhido, textoDoPeriodo, ultimaDataParaMarcar } from "@/features/delivery/regras/diasFechados";
import PerguntaFechaAgora from "./PerguntaFechaAgora";

const VAZIO = { de: "", ate: "" };

/**
 * A data escolhida à mão, para o feriado da cidade, a folga ou as férias. Fechado, é um
 * botão. O segundo campo só serve a quem fecha mais de um dia, e diz isso. O botão de
 * marcar escreve o que vai acontecer, então a data trocada se vê antes de gravar, e o
 * dia que fecharia o delivery aberto agora pergunta antes. O recado do que aconteceu fica
 * aqui: embaixo dos botões quando não foi, e no lugar do formulário, que fecha, quando foi.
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
 * @param {boolean} props.perguntando a pergunta aberta no cartão é a desta data
 * @param {(sim: boolean) => void} props.onPerguntar
 * @param {React.ReactNode} props.resposta o recado do último toque daqui, ou null
 * @param {() => void} props.onDispensar o recado não é mais do que está na tela
 */
export default function EscolherDiaFechado({ hoje, salvando, fechaAgora, onMarcar, perguntando, onPerguntar, resposta, onDispensar }) {
  const id = useId();
  const [aberto, setAberto] = useState(false);
  const [datas, setDatas] = useState(VAZIO);
  const { periodo, erro } = periodoEscolhido(datas, hoje);
  // O ano digitado com um número a mais fica "0277" no campo, igual ao que ainda está
  // sendo escrito: o botão diz onde olhar, sem acusar quem está no meio da data.
  const anoPelaMetade = Boolean(datas.de) && !periodo && !erro;

  const abrir = () => {
    onDispensar();
    setAberto(true);
  };
  if (!aberto) {
    return (
      <>
        {resposta}
        <button type="button" className="dias-fechados__botao dias-fechados__abrir" onClick={abrir} disabled={salvando}>
          Escolher outra data
        </button>
      </>
    );
  }

  const fechar = () => {
    setAberto(false);
    setDatas(VAZIO);
    onPerguntar(false);
  };
  const desistir = () => {
    onDispensar();
    fechar();
  };
  const mudarData = (campo) => (e) => {
    const { value } = e.target;
    setDatas((d) => ({ ...d, [campo]: value }));
    onPerguntar(false);
  };
  const marcar = async () => {
    onPerguntar(false);
    if (await onMarcar(periodo)) fechar();
  };
  const tocarEmMarcar = (e) => {
    e.preventDefault();
    if (!periodo) return;
    if (fechaAgora(periodo)) onPerguntar(true);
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
        <button type="button" className="dias-fechados__botao" onClick={desistir} disabled={salvando}>
          Desistir
        </button>
      </div>
      {perguntando && periodo && fechaAgora(periodo) && (
        <PerguntaFechaAgora salvando={salvando} onSim={marcar} onNao={() => onPerguntar(false)} />
      )}
      {resposta}
    </form>
  );
}
