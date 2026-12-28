import { LuCircleOff, LuListChecks, LuSmartphone, LuTrash2 } from "react-icons/lu";
import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";
import { horaDoSalao } from "@/features/qrNaMesa/regras/pedidoDaMesa";
import { rotuloDaMesa } from "@/features/qrNaMesa/regras/enderecoDaMesa";
import "./PedidoPorLancar.css";

/**
 * Com os itens do pedido da mesa no carrinho (rodada 320): de quem é, para que comanda
 * vai, e o que ainda falta resolver. O item que pede sabor ou tamanho só entra no carrinho
 * depois da escolha, e o Lançar pedido espera por ele.
 *
 * Intuitivo porque o que falta está escrito, com o botão de resolver ao lado, e some à
 * medida que a pessoa resolve. Quando não falta nada, a faixa vira uma linha só, com o
 * próximo passo.
 */
export default function PedidoPorLancar({ pedido }) {
  const { naMao: { mesa, enviado_em, destino, porEscolher, fora }, escolher, tirar, esquecerFora } = pedido;
  return (
    <section className="por-lancar" aria-label={`Pedido da ${rotuloDaMesa(mesa)}`}>
      <p className="por-lancar__titulo">
        <LuSmartphone aria-hidden="true" />
        <span>
          <strong>Pedido da {rotuloDaMesa(mesa)}, das {horaDoSalao(enviado_em)}.</strong>{" "}
          {porEscolher.length > 0 ? `Vai para a ${fmtComanda(destino.comanda)}. Falta escolher${porEscolher.length > 1 ? ` ${porEscolher.length} itens` : ""}:` : `Confira o carrinho e toque em Lançar pedido. Vai para a ${fmtComanda(destino.comanda)}.`}
        </span>
      </p>
      {fora.length > 0 && (
        <div className="por-lancar__fora" role="alert">
          <LuCircleOff aria-hidden="true" />
          <span>Ficou de fora, avise a mesa: {fora.map((f) => `${f.qtd}× ${f.nome} (${f.motivo.replace(/\.$/, "")})`).join("; ")}.</span>
          <button type="button" className="por-lancar__botao" onClick={esquecerFora}>Entendi</button>
        </div>
      )}
      {porEscolher.length > 0 && (
        <ul className="por-lancar__faltas">
          {porEscolher.map((p) => (
            <li key={p.chave} className="por-lancar__falta">
              <span className="por-lancar__nome">
                <strong>{p.qtd}× {p.titulo}</strong>{p.obs && <span>, “{p.obs}”</span>}
              </span>
              <span className="por-lancar__acoes">
                {p.qtd === 1 ? (
                  <button type="button" className="por-lancar__botao por-lancar__botao--cheio" onClick={() => escolher(p.chave, true)} aria-label={`Escolher ${p.titulo}`}><LuListChecks aria-hidden="true" /> Escolher</button>
                ) : (
                  <>
                    <button type="button" className="por-lancar__botao por-lancar__botao--cheio" onClick={() => escolher(p.chave, false)} aria-label={`Escolher ${p.titulo}, um de cada vez`}>Um de cada vez</button>
                    <button type="button" className="por-lancar__botao" onClick={() => escolher(p.chave, true)} aria-label={`Escolher ${p.titulo}, ${p.qtd} iguais`}>{p.qtd} iguais</button>
                  </>
                )}
                <button type="button" className="por-lancar__botao por-lancar__botao--icone" onClick={() => tirar(p.chave)} aria-label={`Tirar ${p.titulo} do pedido`}><LuTrash2 aria-hidden="true" /></button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
