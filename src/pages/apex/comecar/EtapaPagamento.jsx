import { useState } from "react";
import { LuInfo, LuQrCode, LuCreditCard, LuReceipt } from "react-icons/lu";
import { PACOTE_KORA, formatarPrecoPacote } from "@/features/cadastro/regras/pacote";

const ROOT_DOMAIN = (import.meta.env.VITE_ROOT_DOMAIN || "").toLowerCase();
const CONTATO_URL = import.meta.env.VITE_CONTATO_URL || "";
const PROVEDOR = (import.meta.env.VITE_PAGAMENTO_PROVEDOR || "").toLowerCase();

// Débito não entra: o Asaas não cobra assinatura mensal no cartão de débito.
const FORMAS = [
  { id: "pix", rotulo: "Pix", ajuda: "Aprovado na hora. Todo mês chega um Pix novo para pagar.", Icone: LuQrCode },
  { id: "cartao", rotulo: "Cartão de crédito", ajuda: "Cobrado sozinho todo mês no cartão.", Icone: LuCreditCard },
  { id: "boleto", rotulo: "Boleto", ajuda: "Compensa em até 3 dias úteis. Todo mês chega um boleto novo.", Icone: LuReceipt },
];
const NOME_DA_FORMA = { pix: "Pix", cartao: "cartão de crédito", boleto: "boleto" };

/**
 * Etapa 4: o resumo do que vai ser criado e o pagamento.
 *
 * Três situações, e a tela diz claramente qual é a da vez:
 *   - venda online fechada (nenhum gateway contratado ainda): não há botão de
 *     pagar, há "Falar com a Kora", que leva ao contato ou ao pedido de conta;
 *   - aguardando o gateway: link para a página de pagamento e "Já paguei";
 *   - pronto para pagar: um botão com o valor escrito nele.
 */
export default function EtapaPagamento({
  negocio, enviando, erro, vendaFechada, aguardandoPagamento, aoPagar, aoConferirPagamento, aoTrocarForma, aoVoltar,
}) {
  const [forma, setForma] = useState("");
  const preco = formatarPrecoPacote(PACOTE_KORA.precoMensal);
  const endereco = ROOT_DOMAIN ? `${negocio.endereco}.${ROOT_DOMAIN}` : negocio.endereco;

  return (
    <div className="apex-porta__form">
      <dl className="comecar-resumo">
        <div><dt>Estabelecimento</dt><dd>{negocio.estabelecimento}</dd></div>
        <div><dt>Endereço do sistema</dt><dd>{endereco}</dd></div>
        <div><dt>Pacote</dt><dd>{PACOTE_KORA.nome}</dd></div>
        <div className="comecar-resumo__total"><dt>Total hoje</dt><dd>{preco}</dd></div>
      </dl>

      {vendaFechada ? (
        <>
          <div className="comecar-aviso" role="status">
            <LuInfo aria-hidden="true" />
            <p>
              A venda online ainda não abriu. Fale com a Kora que a gente prepara o
              seu sistema com o mesmo nome e endereço que você escolheu.
            </p>
          </div>
          <a
            href={CONTATO_URL || "/criar-conta"}
            className="apex-botao apex-botao--primario apex-porta__enviar"
          >
            Falar com a Kora
          </a>
        </>
      ) : aguardandoPagamento ? (
        <>
          <p className="apex-porta__ajuda">
            {aguardandoPagamento.forma
              ? `Forma escolhida: ${NOME_DA_FORMA[aguardandoPagamento.forma]}. `
              : ""}
            Assim que o pagamento for aprovado, seu sistema é criado na hora.
          </p>
          {aguardandoPagamento.urlPagamento && (
            <a
              href={aguardandoPagamento.urlPagamento}
              target="_blank"
              rel="noopener noreferrer"
              className="apex-botao apex-botao--primario apex-porta__enviar"
            >
              Abrir a página de pagamento
            </a>
          )}
          {erro && <span className="apex-porta__erro-envio" role="alert">{erro}</span>}
          <button
            type="button"
            className="apex-botao apex-botao--outline apex-porta__enviar"
            onClick={aoConferirPagamento}
            disabled={enviando}
            aria-busy={enviando}
          >
            {enviando ? "Conferindo…" : "Já paguei, conferir"}
          </button>
          {aoTrocarForma && (
            <button type="button" className="comecar-voltar" onClick={aoTrocarForma} disabled={enviando}>
              Trocar a forma de pagamento
            </button>
          )}
        </>
      ) : (
        <>
          {PROVEDOR === "teste" && (
            <div className="comecar-aviso comecar-aviso--teste" role="note">
              <LuInfo aria-hidden="true" />
              <p>Ambiente de teste: o pagamento é aprovado na hora e nada é cobrado.</p>
            </div>
          )}
          <fieldset className="comecar-formas">
            <legend>Como você quer pagar?</legend>
            {FORMAS.map(({ id, rotulo, ajuda, Icone }) => (
              <label key={id} className={`comecar-forma${forma === id ? " comecar-forma--ativa" : ""}`}>
                <input type="radio" name="forma" value={id} checked={forma === id} onChange={() => setForma(id)} disabled={enviando} />
                <Icone aria-hidden="true" className="comecar-forma__icone" />
                <span className="comecar-forma__texto">
                  <strong>{rotulo}</strong>
                  <span>{ajuda}</span>
                </span>
              </label>
            ))}
          </fieldset>
          {erro && <span className="apex-porta__erro-envio" role="alert">{erro}</span>}
          <button
            type="button"
            className="apex-botao apex-botao--primario apex-porta__enviar"
            onClick={() => forma && aoPagar(forma)}
            disabled={enviando || !forma}
            aria-busy={enviando}
          >
            {enviando ? "Criando seu sistema…" : forma ? `Pagar ${preco} com ${NOME_DA_FORMA[forma]}` : "Escolha como quer pagar"}
          </button>
        </>
      )}

      {!aguardandoPagamento && (
        <button type="button" className="comecar-voltar" onClick={aoVoltar} disabled={enviando}>
          Voltar
        </button>
      )}
    </div>
  );
}
