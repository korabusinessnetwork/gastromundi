import { detalhesDaLinha, quantidadeDaLinha } from "@/features/comandas/regras/avisoDoPedidoGuardado";

/** Os itens de um cartão dos avisos da rodada 348, como a cozinha os leria. */
export default function ItensDoPedido({ linhas }) {
  return (
    <ul className="aviso-pedidos-guardados__itens">
      {linhas.map((linha) => (
        <li key={linha.uid} className="aviso-pedidos-guardados__item">
          <span className="aviso-pedidos-guardados__quantidade">{quantidadeDaLinha(linha)}×</span>
          <span>
            {linha.name}
            {detalhesDaLinha(linha) && <span className="aviso-pedidos-guardados__detalhe">{detalhesDaLinha(linha)}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
