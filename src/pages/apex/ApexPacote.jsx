import { LuCheck } from "react-icons/lu";
import { PACOTE_KORA, formatarPrecoPacote } from "@/features/cadastro/regras/pacote";
import "./ApexPacote.css";

/**
 * Seção "#preco": o pacote único. Antes havia um construtor de plano por
 * módulo; hoje a Kora vende o sistema web inteiro por um preço só, então a
 * seção é um cartão com o que vem dentro, o preço e uma chamada.
 *
 * O preço vem de `PACOTE_KORA` (supabase/functions/_shared/pacoteKora.js), o
 * mesmo número que o cadastro mostra e que a Edge Function cobra.
 *
 * Por que é intuitivo: não há o que escolher nem somar; o visitante lê o que
 * recebe, vê quanto custa e tem um botão só, que leva ao cadastro.
 */
export default function ApexPacote() {
  return (
    <section id="preco" className="apex-pacote">
      <div className="apex-container apex-pacote__conteudo">
        <div className="apex-pacote__cabecalho">
          <span className="apex-kicker">Preço</span>
          <h2 className="apex-pacote__titulo">Um pacote só, com o sistema inteiro</h2>
          <p className="apex-pacote__subtitulo">
            Sem módulo extra para destravar e sem surpresa na fatura.
          </p>
        </div>

        <div className="apex-pacote__cartao">
          <div className="apex-pacote__topo">
            <span className="apex-pacote__nome">{PACOTE_KORA.nome}</span>
            <span className="apex-pacote__preco">
              {formatarPrecoPacote(PACOTE_KORA.precoMensal)}
              <span className="apex-pacote__periodo">/mês</span>
            </span>
          </div>

          <ul className="apex-pacote__itens">
            {PACOTE_KORA.itens.map((item) => (
              <li key={item}>
                <LuCheck className="apex-pacote__visto" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>

          <a href="/comecar" className="apex-botao apex-botao--primario apex-pacote__cta">
            Começar agora
          </a>
          <span className="apex-pacote__nota">
            Mensal, sem fidelidade e sem multa para cancelar.
          </span>
        </div>
      </div>
    </section>
  );
}
