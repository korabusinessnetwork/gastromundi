import { useEffect } from "react";
import { LuInfo } from "react-icons/lu";
import KoraMonograma from "./KoraMonograma";
import ApexRodape from "./ApexRodape";
import { ATUALIZADO_EM, VERSAO_DOS_DOCUMENTOS, camposPendentes, pedacosDoTexto } from "@/features/apex/regras/documentosLegais";
import { dataPorExtenso } from "@/features/apex/regras/notasDeAtualizacao";
import "./ApexPage.css";
import "./ApexPorta.css";
import "./ApexDocumentoLegal.css";

// O campo da empresa que ainda falta aparece destacado, nunca escondido.
const comPendentes = (texto) =>
  pedacosDoTexto(texto).map((p, i) =>
    p.pendente ? <mark key={i} className="apex-legal__pendente">{p.texto}</mark> : <span key={i}>{p.texto}</span>,
  );

/**
 * Página de um documento legal do site (termos de uso, política de
 * privacidade). Os textos moram em `features/apex/regras/documentosLegais.js`.
 *
 * Por que é intuitivo (Princípio nº 1): uma coluna só, com o título, a data da
 * última atualização e um resumo de uma linha no topo; o índice logo abaixo leva
 * direto à parte que interessa; cada seção é numerada e curta, com listas onde
 * há várias regras. Enquanto faltar algum dado da empresa, a página diz que o
 * texto está em revisão, e o campo que falta aparece destacado.
 *
 * @param {{ documento: { titulo: string, resumo: string, secoes: Array } }} props
 */
export default function ApexDocumentoLegal({ documento }) {
  const emRevisao = camposPendentes().length > 0;

  useEffect(() => {
    document.title = `${documento.titulo} · Kora`;
  }, [documento.titulo]);

  return (
    <div className="apex apex-porta apex-legal">
      <header className="apex-porta__topo">
        <a href="/" className="apex-porta__marca" aria-label="KORA, voltar ao site">
          <KoraMonograma className="apex-porta__monograma" />
          <span className="apex-porta__wordmark">KORA</span>
        </a>
        <a href="/" className="apex-porta__voltar">← Voltar ao site</a>
      </header>

      <main className="apex-legal__conteudo">
        <h1 className="apex-legal__titulo">{documento.titulo}</h1>
        <p className="apex-legal__data">
          Atualizado em {dataPorExtenso(ATUALIZADO_EM)}, versão {VERSAO_DOS_DOCUMENTOS}
        </p>
        <p className="apex-legal__resumo">{documento.resumo}</p>

        {emRevisao && (
          <div className="apex-legal__revisao" role="note">
            <LuInfo aria-hidden="true" />
            <p>Este texto está em revisão e ainda não vale. Os campos destacados serão preenchidos na versão final.</p>
          </div>
        )}

        <nav className="apex-legal__indice" aria-label="Nesta página">
          <ol>
            {documento.secoes.map((secao, i) => (
              <li key={secao.titulo}><a href={`#secao-${i + 1}`}>{secao.titulo}</a></li>
            ))}
          </ol>
        </nav>

        {documento.secoes.map((secao, i) => (
          <section key={secao.titulo} id={`secao-${i + 1}`} className="apex-legal__secao">
            <h2 className="apex-legal__secao-titulo">{secao.titulo}</h2>
            {secao.blocos.map((bloco, j) =>
              typeof bloco === "string" ? (
                <p key={j} className="apex-legal__paragrafo">{comPendentes(bloco)}</p>
              ) : (
                <ul key={j} className="apex-legal__lista">
                  {bloco.itens.map((item) => <li key={item}>{comPendentes(item)}</li>)}
                </ul>
              ),
            )}
          </section>
        ))}

        <p className="apex-legal__outros">
          Veja também: <a href="/termos">Termos de uso</a> e <a href="/privacidade">Política de privacidade</a>.
        </p>
      </main>

      <ApexRodape />
    </div>
  );
}
