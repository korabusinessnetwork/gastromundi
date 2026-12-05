import { LuInfo } from "react-icons/lu";
import { useEffect } from "react";
import { Link } from "react-router-dom";
import ApexPortaShell from "../ApexPortaShell";
import IndicadorEtapas from "./IndicadorEtapas";
import EtapaConta from "./EtapaConta";
import EtapaEntrar from "./EtapaEntrar";
import EtapaEstabelecimento from "./EtapaEstabelecimento";
import EtapaPacote from "./EtapaPacote";
import EtapaPagamento from "./EtapaPagamento";
import EtapaPronto from "./EtapaPronto";
import { useCadastro } from "@/features/cadastro/hooks/useCadastro";
import "./ComecarPage.css";

const VENDA_ONLINE = !!(import.meta.env.VITE_PAGAMENTO_PROVEDOR || "").trim();
const CONTATO_URL = import.meta.env.VITE_CONTATO_URL || "";

const TITULOS = {
  conta: { titulo: "Crie sua conta", subtitulo: "Leva dois minutos. Depois você escolhe o endereço do seu sistema e já começa a vender." },
  estabelecimento: { titulo: "Seu negócio", subtitulo: "Como ele se chama e por qual endereço sua equipe vai entrar." },
  pacote: { titulo: "Seu pacote", subtitulo: "O sistema inteiro, do caixa à nota fiscal, num preço só." },
  pagamento: { titulo: "Pagamento", subtitulo: "Confira o resumo. Com o pagamento aprovado, seu sistema é criado na hora." },
};

/**
 * `kora.codes/comecar`, o cadastro sozinho: conta, negócio, pacote,
 * pagamento e pronto, uma etapa por vez no mesmo cartão das outras portas
 * do site.
 *
 * Por que é intuitivo (Princípio nº 1): uma pergunta por tela e o caminho
 * sempre à vista no indicador de passos; cada etapa tem um botão principal só,
 * com o que vai acontecer escrito nele ("Pagar R$ 89,90 e criar meu sistema");
 * o endereço confere sozinho se está livre e oferece o próximo livre; quem
 * fecha a aba volta no passo em que parou; e o "Pronto" entrega o endereço, o
 * usuário e a origem da senha, sem nada para adivinhar.
 */
export default function ComecarPage() {
  const c = useCadastro({ vendaOnline: VENDA_ONLINE });

  useEffect(() => {
    document.title = "Começar · Kora";
  }, []);

  if (c.carregando) {
    return (
      <ApexPortaShell titulo="Começar agora">
        <p className="apex-porta__ajuda" role="status">Carregando…</p>
      </ApexPortaShell>
    );
  }

  // Venda online fechada (gateway ainda não ligado): avisa ANTES de criar a
  // conta. Deixar criar a conta e travar só no pagamento deixaria conta solta,
  // sem estabelecimento, e a pessoa descobriria depois de preencher tudo.
  if (!VENDA_ONLINE && c.etapa === "conta") {
    return (
      <ApexPortaShell titulo="Começar agora">
        <div className="comecar-aviso" role="status">
          <LuInfo aria-hidden="true" />
          <p>
            A contratação pelo site abre em breve. Fale com a Kora que a gente cria o
            seu sistema hoje mesmo, pelo mesmo preço.
          </p>
        </div>
        <a href={CONTATO_URL || "/criar-conta"} className="apex-botao apex-botao--primario apex-porta__enviar">
          Falar com a Kora
        </a>
      </ApexPortaShell>
    );
  }

  if (c.etapa === "pronto" && c.pronto) {
    const primeiroNome = (c.responsavel || "").trim().split(" ")[0];
    return (
      <ApexPortaShell titulo={primeiroNome ? `Tudo pronto, ${primeiroNome}!` : "Tudo pronto!"}>
        <IndicadorEtapas etapa="pronto" />
        <EtapaPronto pronto={c.pronto} estabelecimento={c.negocio.estabelecimento} />
      </ApexPortaShell>
    );
  }

  const { titulo, subtitulo } = c.etapa === "conta" && c.modoEntrar
    ? { titulo: "Entre na sua conta", subtitulo: "Use o e-mail e a senha que você criou. Você continua de onde parou." }
    : TITULOS[c.etapa] ?? TITULOS.conta;

  return (
    <ApexPortaShell
      titulo={titulo}
      subtitulo={subtitulo}
      rodape={c.etapa === "conta" ? (
        <p className="apex-porta__rodape">
          Já tem um sistema KORA? <Link to="/entrar">Entrar no seu estabelecimento</Link>
        </p>
      ) : null}
    >
      <IndicadorEtapas etapa={c.etapa} />

      {c.etapa === "conta" && c.modoEntrar && (
        <EtapaEntrar
          confirmado={new URLSearchParams(window.location.search).has("confirmado")}
          enviando={c.enviando}
          erroGeral={c.erro}
          aoEntrar={c.aoEntrar}
          aoCriarConta={() => c.setModoEntrar(false)}
        />
      )}
      {c.etapa === "conta" && !c.modoEntrar && (
        <EtapaConta
          enviando={c.enviando}
          erroGeral={c.erro}
          confirmarEmail={c.confirmarEmail}
          aoCriarConta={c.aoCriarConta}
          aoJaConfirmei={c.aoJaConfirmei}
          aoQuererEntrar={() => c.setModoEntrar(true)}
        />
      )}
      {c.etapa === "estabelecimento" && (
        <EtapaEstabelecimento
          inicial={c.negocio}
          erroDoServidor={c.erroEndereco}
          aoContinuar={c.aoDefinirNegocio}
        />
      )}
      {c.etapa === "pacote" && <EtapaPacote aoEscolher={c.avancar} aoVoltar={c.voltar} />}
      {c.etapa === "pagamento" && (
        <EtapaPagamento
          negocio={c.negocio}
          enviando={c.enviando}
          erro={c.erro}
          vendaFechada={c.vendaFechada}
          aguardandoPagamento={c.aguardandoPagamento}
          aoPagar={c.aoPagar}
          aoConferirPagamento={c.aoConferirPagamento}
          aoTrocarForma={c.aoTrocarForma}
          aoVoltar={c.voltar}
        />
      )}
    </ApexPortaShell>
  );
}
