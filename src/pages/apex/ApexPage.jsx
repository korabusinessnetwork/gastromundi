import { useEffect } from "react";
import "./ApexPage.css";
import ApexNav from "./ApexNav";
import ApexHero from "./ApexHero";
import ApexProva from "./ApexProva";
import ApexInimigo from "./ApexInimigo";
import ApexFuncionalidades from "./ApexFuncionalidades";
import ApexComoFunciona from "./ApexComoFunciona";
import ApexPacote from "./ApexPacote";
import ApexFaq from "./ApexFaq";
import ApexDemo from "./ApexDemo";
import ApexRodape from "./ApexRodape";

/**
 * Site institucional do apex kora.codes (landing de vendas — handoff
 * "design_handoff_site_kora", hi-fi). Quem cai aqui é um dono de
 * restaurante/bar/café avaliando o produto; o funil é atenção →
 * confiança/prova → oferta, terminando em "Começar agora", que leva ao
 * cadastro sozinho (/comecar): o próprio cliente cria a conta, paga o
 * pacote único (ApexPacote) e o estabelecimento nasce na hora.
 *
 * Cada estabelecimento cliente continua acessando pelo seu subdomínio
 * (vai direto ao login com a marca dele) — o site tem um "Entrar"
 * discreto na nav para quem chegar aqui por engano.
 *
 * Estática: sem rotas, sem Supabase, sem estado. Uma seção por
 * componente/arquivo (padrão do projeto), CSS co-localizado
 * (decisões 018/023), tokens --kora-* escopados em .apex.
 */

export default function ApexPage() {
  useEffect(() => {
    document.title = "Kora PDV";
  }, []);

  return (
    <div className="apex">
      <ApexNav />
      <main>
        <ApexHero />
        <ApexProva />
        <ApexInimigo />
        <ApexFuncionalidades />
        <ApexComoFunciona />
        <ApexPacote />
        <ApexFaq />
        <ApexDemo />
      </main>
      <ApexRodape />
    </div>
  );
}
