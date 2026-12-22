import "./ApexRodape.css";
import KoraMonograma from "./KoraMonograma";

/**
 * Rodapé — fecha a página com a marca discreta (monograma acinzentado)
 * e o ano dinâmico no copyright, pra não precisar tocar no código todo
 * ano só pra atualizar a data.
 */
export default function ApexRodape() {
  const ano = new Date().getFullYear();

  return (
    <footer className="apex-rodape">
      <div className="apex-rodape__marca">
        <KoraMonograma className="apex-rodape__monograma" haste="var(--kora-nevoa)" />
        <span className="apex-rodape__wordmark">KORA</span>
      </div>
      <nav className="apex-rodape__links" aria-label="Links do rodapé">
        <a href="/patchnotes" className="apex-rodape__link">Novidades do sistema</a>
        <a href="/termos" className="apex-rodape__link">Termos de uso</a>
        <a href="/privacidade" className="apex-rodape__link">Política de privacidade</a>
      </nav>
      <span className="apex-rodape__copyright">
        © {ano} KORA Sistemas · O PDV que se adapta a você
      </span>
    </footer>
  );
}
