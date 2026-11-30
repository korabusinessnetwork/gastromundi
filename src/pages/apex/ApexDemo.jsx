import "./ApexDemo.css";
import KoraMonograma from "./KoraMonograma";

/**
 * Seção "#demo", fechamento da página: fundo escuro igual ao hero pra
 * fechar o funil no mesmo tom visual. A chamada principal é o cadastro
 * sozinho (/comecar); quem ainda quer ver antes tem o protótipo navegável
 * (/demo) como segunda opção.
 */
export default function ApexDemo() {
  return (
    <section id="demo" className="apex-demo">
      <div className="apex-container apex-demo__conteudo">
        <KoraMonograma className="apex-demo__monograma" haste="var(--kora-lilas)" />
        <h2 className="apex-demo__titulo">
          Seu sistema no ar ainda hoje
        </h2>
        <p className="apex-demo__paragrafo">
          Crie a conta, escolha o endereço e comece a vender. Se preferir ver
          antes, o KORA de demonstração abre na hora, com dados fictícios.
        </p>

        <div className="apex-demo__ctas">
          <a href="/comecar" className="apex-botao apex-botao--verde apex-demo__cta">
            Começar agora
          </a>
          <a href="/demo" className="apex-botao apex-botao--outline-escuro apex-demo__cta">
            Ver o KORA rodando
          </a>
        </div>

        <span className="apex-demo__microcopy">
          Sem fidelidade, sem instalar nada, pronto na hora
        </span>
      </div>
    </section>
  );
}
