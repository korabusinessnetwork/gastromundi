import { LuLogOut, LuUserX } from "react-icons/lu";
import "./AcessoDesligado.css";

/**
 * O que o Console mostra a quem foi desligado da equipe da Kora com a tela
 * aberta (rodada 260). O banco esconde os estabelecimentos sem dar erro, e a tela
 * dizia "Nenhum estabelecimento ainda", o que assusta e é mentira.
 *
 * Por que é intuitiva (Princípio nº1): uma frase que diz o que aconteceu, uma que
 * diz com quem falar, e um botão só.
 */
export default function AcessoDesligado({ onSair }) {
  return (
    <main className="acesso-desligado">
      <div className="acesso-desligado__caixa" role="alert">
        <LuUserX size={34} className="acesso-desligado__icone" aria-hidden />
        <h1 className="acesso-desligado__titulo">Seu acesso ao Console foi desligado.</h1>
        <p className="acesso-desligado__texto">Fale com quem administra a Kora.</p>
        <button type="button" className="acesso-desligado__sair" onClick={onSair}>
          <LuLogOut size={18} aria-hidden /> Sair
        </button>
      </div>
    </main>
  );
}
