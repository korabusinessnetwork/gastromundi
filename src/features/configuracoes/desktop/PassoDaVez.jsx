import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { LuChevronRight } from "react-icons/lu";
import { NAO_DEU_PARA_SALVAR } from "@/features/configuracoes/regras/primeirosPassos";

/** O botão do último passo quando a tela já é a Frente de Caixa. */
const ROTULOS_DA_ACAO = { "abrir-caixa": "Abrir caixa", "nova-comanda": "Nova comanda" };

/**
 * O passo em destaque dos Primeiros passos, com o que fazer agora: responder
 * ali mesmo, abrir a tela que resolve, ou pular.
 */
export default function PassoDaVez({ passo, numero, guia, acoes, aoEscolher }) {
  const navigate = useNavigate();
  const [salvando, setSalvando] = useState(null); // qual botão está gravando
  const [falhou, setFalhou] = useState(false);
  const agirAqui = acoes?.[passo.acao];

  const gravar = async (qual, acao) => {
    setSalvando(qual);
    setFalhou(false);
    const resultado = await acao();
    setSalvando(null);
    setFalhou(!!resultado?.error);
  };

  const resolver = () => {
    aoEscolher?.();
    if (agirAqui) agirAqui();
    else navigate(passo.destino);
  };

  return (
    <li className="primeiros-passos__vez" aria-current="step">
      <span className="primeiros-passos__marca primeiros-passos__marca--vez" aria-hidden="true">{numero}</span>
      <div className="primeiros-passos__vez-corpo">
        <b className="primeiros-passos__vez-titulo">{passo.titulo}</b>
        <span className="primeiros-passos__vez-texto">{passo.texto}</span>

        {passo.opcoes && (
          <div className="primeiros-passos__opcoes">
            {passo.opcoes.map((o) => (
              <button key={o.id} type="button" className="primeiros-passos__opcao" disabled={!!salvando}
                onClick={() => gravar(o.id, () => guia.confirmarAtendimento(o.id))}>
                <b>{salvando === o.id ? "Salvando..." : o.nome}</b>
                <span>{o.ajuda}</span>
              </button>
            ))}
          </div>
        )}

        {!passo.podeAbrir && (
          <span className="primeiros-passos__vez-texto">Seu acesso não abre esta tela. Fale com o administrador.</span>
        )}

        {((passo.botao && passo.podeAbrir) || passo.podePular) && (
          <div className="primeiros-passos__acoes">
            {passo.botao && passo.podeAbrir && (
              <button type="button" className="primeiros-passos__resolver" onClick={resolver}>
                {agirAqui ? ROTULOS_DA_ACAO[passo.acao] : passo.botao}
                <LuChevronRight size={18} aria-hidden="true" />
              </button>
            )}
            {passo.podePular && (
              <button type="button" className="primeiros-passos__pular" disabled={!!salvando}
                onClick={() => gravar("pular", guia.pularEquipe)}>
                {salvando === "pular" ? "Salvando..." : "Pular"}
              </button>
            )}
          </div>
        )}

        {falhou && (
          <span role="alert" className="primeiros-passos__falha">{NAO_DEU_PARA_SALVAR}</span>
        )}
      </div>
    </li>
  );
}
