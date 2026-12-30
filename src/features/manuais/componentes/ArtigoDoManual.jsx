import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { LuArrowRight, LuClock, LuLock, LuSparkles } from "react-icons/lu";
import { useSessao } from "@/context/AppContext";
import { tituloDaArea } from "../regras/areas";
import { minutosDeLeitura } from "../regras/leitura";
import { abreComSenha, podeAbrirTela, telaNoPlano, telaServeAoCargo } from "../regras/telas";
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
 * Ao abrir, a página sobe para o começo do artigo, com o "Voltar aos manuais" à
 * vista mesmo quando o cartão estava lá embaixo no índice, e o foco vai para o
 * título: o leitor de tela anuncia o que abriu.
 *
 * O botão da tela só aparece para quem abre a tela; sem a permissão, a rota
 * protegida mandaria a pessoa calada para outra tela. No lugar dele, a frase
 * diz a quem pedir (ajuste 1 da revisão da rodada 226). Com a tela fora do
 * plano, a frase diz isso, e não manda pedir permissão, que não abriria a tela
 * (ajuste 2: o artigo sem módulo aparece em todo plano). E a tela que o cargo não
 * pode ter também não manda pedir (rodada 318). O Relatório de quem o abre pelo
 * cadeado do menu diz isso, em vez de mandar pedir a permissão (rodada 341).
 * @param {{ artigo: object, onVoltar: () => void, onIrPara?: (tela: object) => void }} props
 *   `onIrPara` recebe a tela do artigo (o celular abre a versão dele); sem ele, navega.
 */
export default function ArtigoDoManual({ artigo, onVoltar, onIrPara }) {
  const navigate = useNavigate();
  const { currentUser, moduloHabilitado } = useSessao();
  const comeco = useRef(null);
  const titulo = useRef(null);
  useEffect(() => {
    comeco.current?.scrollIntoView?.({ block: "start" });
    titulo.current?.focus({ preventScroll: true });
  }, [artigo.id]);

  const tela = artigo.tela;
  const noPlano = tela && telaNoPlano(tela.rota, (modulo) => moduloHabilitado?.(modulo) ?? true);
  // A seção da Gestão pede a permissão dela, além da Gestão (rodada 280: o
  // Gerente abre a Gestão e não vê as seções que gravam nos cadastros).
  const permDaSecao = tela?.secao ? SECOES_DA_GESTAO.find((s) => s.id === tela.secao)?.perm : null;
  const comAcesso = noPlano && podeAbrirTela(tela.rota, currentUser)
    && (!permDaSecao || !!currentUser?.permissions?.[permDaSecao]);
  // A seção da Gestão vai no estado do endereço, e a Gestão já abre nela (AdminView).
  const irParaTela = () => {
    if (onIrPara) onIrPara(tela);
    else navigate(tela.rota, { state: { secao: tela.secao ?? null } });
  };

  return (
    <article ref={comeco} className="manual-artigo">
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
                {abreComSenha(tela.rota, currentUser)
                  ? `Para abrir a tela ${tela.rotulo}, toque nela no menu do computador e peça a senha de um gerente ou administrador com a permissão Relatórios.`
                  : telaServeAoCargo(tela.rota, currentUser?.role, permDaSecao)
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
