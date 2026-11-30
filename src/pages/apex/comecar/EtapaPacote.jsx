import { LuCheck } from "react-icons/lu";
import { PACOTE_KORA, formatarPrecoPacote } from "@/features/cadastro/regras/pacote";

/**
 * Etapa 3: o pacote. É um só, então a tela não pede escolha entre opções:
 * mostra o que vem dentro e o preço, e o botão confirma.
 */
export default function EtapaPacote({ aoEscolher, aoVoltar }) {
  return (
    <div className="apex-porta__form">
      <div className="comecar-pacote">
        <div className="comecar-pacote__topo">
          <strong className="comecar-pacote__nome">{PACOTE_KORA.nome}</strong>
          <span className="comecar-pacote__preco">
            {formatarPrecoPacote(PACOTE_KORA.precoMensal)}<span>/mês</span>
          </span>
        </div>
        <ul className="comecar-pacote__itens">
          {PACOTE_KORA.itens.map((item) => (
            <li key={item}><LuCheck aria-hidden="true" /> {item}</li>
          ))}
        </ul>
        <span className="apex-porta__ajuda">Sem fidelidade, você cancela quando quiser.</span>
      </div>

      <button type="button" className="apex-botao apex-botao--primario apex-porta__enviar" onClick={aoEscolher}>
        Quero este pacote
      </button>
      <button type="button" className="comecar-voltar" onClick={aoVoltar}>Voltar</button>
    </div>
  );
}
