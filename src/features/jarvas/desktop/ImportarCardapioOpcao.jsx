import "./ImportarCardapioOpcao.css";

/**
 * Uma resposta da conversa do cadastro de cardápio (rodada 218): botão grande
 * com o que ele faz escrito nele, e uma linha de ajuda quando precisa.
 * @param {{ titulo: string, ajuda?: string, onClick: () => void }} props
 */
export default function ImportarCardapioOpcao({ titulo, ajuda, onClick }) {
  return (
    <button type="button" className="cardapio-opcao" onClick={onClick}>
      <span className="cardapio-opcao__titulo">{titulo}</span>
      {ajuda && <span className="cardapio-opcao__ajuda">{ajuda}</span>}
    </button>
  );
}
