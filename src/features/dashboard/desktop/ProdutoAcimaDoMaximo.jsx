import { useEffect, useRef } from "react";
import { formatarReais } from "@/lib/dinheiro";
import { fraseDaMudanca, fraseDoCusto, textoDoQueFalta } from "@/features/cardapio/regras/precoSugerido";
import AvisosDoProduto from "@/features/cardapio/desktop/produtos/AvisosDoProduto";
import MudarPrecoDoProduto from "./MudarPrecoDoProduto";
import "./ProdutoAcimaDoMaximo.css";

// Um produto da lista: o que ele custa hoje, quanto cobrar e, para quem pode, a
// mudança do preço ali mesmo.
export default function ProdutoAcimaDoMaximo({ item, base, limite, podeMudar, aberto, ocupado, mudando, onAbrir, onConfirmar }) {
  const { nome, preco, custo, sugestao } = item;
  const botao = useRef(null);
  const estavaAberto = useRef(false);
  // Desistir com o Esc tira o campo da tela, e o foco ficaria perdido.
  useEffect(() => {
    if (estavaAberto.current && !aberto && document.activeElement === document.body) botao.current?.focus();
    estavaAberto.current = aberto;
  }, [aberto]);

  return (
    <li className="produto-acima">
      <div className="produto-acima__linha">
        <div className="produto-acima__dados">
          <strong className="produto-acima__nome">{nome}</strong>
          <span className="produto-acima__hoje">Hoje {formatarReais(preco)}, com {formatarReais(custo)} de custo</span>
          <span className="produto-acima__peso">{fraseDoCusto({ custo: sugestao?.custo ?? custo, preco, limite })}</span>
        </div>
        {sugestao?.situacao === "pronta" && (
          <div className="produto-acima__sugestao">
            <span className="produto-acima__rotulo">Preço sugerido</span>
            <strong className="produto-acima__valor">{formatarReais(sugestao.sugerido)}</strong>
            <span className="produto-acima__rotulo">{fraseDaMudanca(sugestao.diferenca)}</span>
          </div>
        )}
        {podeMudar && sugestao && (
          <button ref={botao} type="button" className="produto-acima__botao" aria-expanded={aberto} disabled={ocupado} onClick={onAbrir}>
            {aberto ? "Desistir" : "Mudar preço"}
          </button>
        )}
      </div>
      {sugestao?.situacao === "incompleta" && (
        <p className="produto-acima__nota">{textoDoQueFalta(sugestao.falta)} Sem isso o custo não está certo, então o sistema não sugere preço. Complete em Gestão, Ficha Técnica.</p>
      )}
      <AvisosDoProduto base={base} produtoId={item.id} className="produto-acima__nota" />
      {aberto && <MudarPrecoDoProduto item={item} ocupado={ocupado} mudando={mudando} onConfirmar={onConfirmar} />}
    </li>
  );
}
