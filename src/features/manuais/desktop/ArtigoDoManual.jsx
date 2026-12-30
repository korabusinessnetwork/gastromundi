import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { LuArrowRight, LuClock, LuLock, LuSparkles } from "react-icons/lu";
import { useSessao } from "@/context/AppContext";
import { tituloDaArea } from "../regras/areas";
import { minutosDeLeitura } from "../regras/leitura";
import { podeAbrirTela, telaNoPlano, telaServeAoCargo } from "../regras/telas";
import { SECOES as SECOES_DA_GESTAO } from "@/features/admin/desktop/apoio";
import BotaoVoltar from "./BotaoVoltar";
import SecaoDoArtigo from "./SecaoDoArtigo";
import TextoComRotulos from "./TextoComRotulos";
import "./ArtigoDoManual.css";

/**
 * Um artigo do blog dos manuais: "Voltar aos manuais" no topo, o assunto, o
 * título, o resumo, as seções com os passos numerados e a dica, e no fim, quando
 * o artigo tem tela, o botão que leva até ela.
 *
 * Ao abrir, o foco vai para o título: o artigo começa do topo mesmo quando o
 * cartão estava lá embaixo no índice, e o leitor de tela anuncia o que abriu.
 *
 * O botão da tela só aparece para quem abre a tela; sem a permissão, a rota
 * protegida mandaria a pessoa calada para outra tela. No lugar dele, a frase
 * diz a quem pedir (ajuste 1 da revisão da rodada 226). Com a tela fora do
 * plano, a frase diz isso, e não manda pedir permissão, que não abriria a tela
 * (ajuste 2: o artigo sem módulo aparece em todo plano). E a tela que o cargo não
 * pode ter também não manda pedir (rodada 318).
 * @param {{ artigo: object, onVoltar: () => void, onAbrirSecao?: (secao: string | null) => void }} props
 */
export default function ArtigoDoManual({ artigo, onVoltar, onAbrirSecao }) {
  const navigate = useNavigate();
  const { currentUser, moduloHabilitado } = useSessao();
  const titulo = useRef(null);
  useEffect(() => {
    titulo.current?.focus();
  }, [artigo.id]);

  const tela = artigo.tela;
  const noPlano = tela && telaNoPlano(tela.rota, (modulo) => moduloHabilitado?.(modulo) ?? true);
  // A seção da Gestão pede a permissão dela, além da Gestão (rodada 280: o
  // Gerente abre a Gestão e não vê as seções que gravam nos cadastros).
  const permDaSecao = tela?.secao ? SECOES_DA_GESTAO.find((s) => s.id === tela.secao)?.perm : null;
  const comAcesso = noPlano && podeAbrirTela(tela.rota, currentUser)
    && (!permDaSecao || !!currentUser?.permissions?.[permDaSecao]);
  // O manual mora dentro da Gestão (/app/admin): navegar para lá não muda nada
  // na tela. A seção da Gestão abre pela própria Gestão (revisão de segurança da
  // rodada 226, A-1); sem seção, volta à grade dela.
  const irParaTela = () => {
    if (tela.rota === "/app/admin" && onAbrirSecao) onAbrirSecao(tela.secao ?? null);
    else navigate(tela.rota);
  };

  return (
    <article className="manual-artigo">
      <BotaoVoltar rotulo="Voltar aos manuais" onClick={onVoltar} />

      <header className="manual-artigo__topo">
        <div className="manual-artigo__meta">
          <span className="manual-artigo__assunto">{tituloDaArea(artigo.area)}</span>
          <span className="manual-artigo__tempo">
            <LuClock size={14} aria-hidden="true" />
            {`${minutosDeLeitura(artigo)} min de leitura`}
          </span>
        </div>
        <h1 ref={titulo} tabIndex={-1} className="manual-artigo__titulo">
          <TextoComRotulos texto={artigo.titulo} />
        </h1>
        <p className="manual-artigo__resumo">
          <TextoComRotulos texto={artigo.resumo} />
        </p>
      </header>

      {artigo.secoes.map((secao, i) => (
        <SecaoDoArtigo key={i} secao={secao} />
      ))}

      {tela && (
        <footer className="manual-artigo__rodape">
          {comAcesso && (
            <>
              <p className="manual-artigo__convite">Agora é só abrir a tela e seguir os passos.</p>
              <button type="button" className="manual-artigo__ir" onClick={irParaTela}>
                {`Ir para ${tela.rotulo}`}
                <LuArrowRight size={18} aria-hidden="true" />
              </button>
            </>
          )}
          {noPlano && !comAcesso && (
            <p className="manual-artigo__sem-acesso">
              <LuLock size={20} aria-hidden="true" />
              <span>
                {telaServeAoCargo(tela.rota, currentUser?.role, permDaSecao)
                  ? `Você ainda não tem acesso à tela ${tela.rotulo}. Peça a quem cuida das permissões para liberar esta tela.`
                  : `A tela ${tela.rotulo} não é do seu cargo. Se precisar de algo dela, fale com a gerência.`}
              </span>
            </p>
          )}
          {!noPlano && (
            <p className="manual-artigo__sem-acesso">
              <LuSparkles size={20} aria-hidden="true" />
              <span>{`A tela ${tela.rotulo} não está no plano atual do estabelecimento.`}</span>
            </p>
          )}
        </footer>
      )}
    </article>
  );
}
