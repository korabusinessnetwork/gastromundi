/**
 * Em que pé está a conferência dos pedidos já agendados: conferindo, não deu ou
 * conferiu. Usada na lista, sobre todos os dias marcados, e no recado de quem acabou de
 * marcar, sobre aquele período. O que ela achou, quem diz é a linha do dia e o recado.
 *
 * Na segunda tentativa a frase e o botão mudam: o que falha na hora pareceria um botão
 * que não faz nada.
 *
 * @param {object} props
 * @param {"conferindo"|"falhou"|"conferiu"} props.estado
 * @param {boolean} props.tentouDeNovo já não deu antes, e a pessoa pediu de novo
 * @param {string} props.para "os dias marcados", "esse dia" ou "esses dias"
 * @param {boolean} props.tem há pedido agendado
 * @param {boolean} props.salvando
 * @param {() => void} props.onConferir
 * @param {string} [props.papel] o role do aviso de que não deu
 */
export default function ConferenciaDosPedidos({ estado, tentouDeNovo, para, tem, salvando, onConferir, papel }) {
  const conferindo = estado === "conferindo";
  if (estado === "conferiu") {
    return tem ? null : <p className="dias-fechados__ajuda">Nenhum pedido agendado para {para}.</p>;
  }
  const andamento = `Conferindo se há pedido agendado para ${para}…`;
  if (conferindo && !tentouDeNovo) return <p className="dias-fechados__ajuda">{andamento}</p>;
  return (
    <div className="dias-fechados__aviso" role={papel}>
      <span>
        {conferindo
          ? andamento
          : `${tentouDeNovo ? "Ainda não" : "Não"} deu para conferir se há pedido agendado para ${para}.${tentouDeNovo ? " Confira a internet." : ""}`}
      </span>
      <button type="button" className="dias-fechados__botao" onClick={onConferir} disabled={salvando || conferindo}>
        {conferindo ? "Conferindo…" : "Conferir de novo"}
      </button>
    </div>
  );
}
