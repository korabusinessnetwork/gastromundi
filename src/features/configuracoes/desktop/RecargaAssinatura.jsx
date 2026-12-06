import { useState } from "react";
import { LuQrCode, LuCreditCard, LuWallet, LuLoaderCircle, LuExternalLink, LuRefreshCw, LuCalendarClock } from "react-icons/lu";
import { PERIODOS_ASSINATURA, precoDoPeriodoCentavos } from "@/features/cadastro/regras/pacote";
import { formatarDocumento, apenasDigitos } from "@/lib/documento";
import { formatarReais } from "@/lib/dinheiro";
import { useRecargaAssinatura } from "@/features/assinatura/hooks/useRecargaAssinatura";
import "./RecargaAssinatura.css";

const FORMAS = [
  { id: "pix", rotulo: "Pix", ajuda: "Aprovado na hora.", Icone: LuQrCode },
  { id: "cartao", rotulo: "Cartão de crédito", ajuda: "À vista.", Icone: LuCreditCard },
  { id: "debito", rotulo: "Débito", ajuda: "Pago na página do Asaas.", Icone: LuWallet },
];
const NOME_DA_FORMA = { pix: "Pix", cartao: "cartão de crédito", debito: "débito" };
const ROTULO_PERIODO = Object.fromEntries(PERIODOS_ASSINATURA.map((p) => [p.meses, p.rotulo]));

const reais = (centavos) => formatarReais(centavos / 100);

function frasesDosDias(dias, vencimento) {
  const data = vencimento ? new Date(`${vencimento}T12:00:00`).toLocaleDateString("pt-BR") : "";
  if (dias == null) return { grande: "Sem data de vencimento", pequena: "" };
  if (dias > 1) return { grande: `Faltam ${dias} dias`, pequena: `O sistema funciona até ${data}.` };
  if (dias === 1) return { grande: "Falta 1 dia", pequena: `O sistema funciona até ${data}.` };
  if (dias === 0) return { grande: "Vence hoje", pequena: "Adicione dias para o sistema continuar funcionando." };
  return { grande: `Venceu há ${-dias} ${-dias === 1 ? "dia" : "dias"}`, pequena: "Adicione dias para o sistema voltar a funcionar normalmente." };
}

/**
 * Minha assinatura: quantos dias de uso restam e a compra de mais dias
 * (pedido do dono, 2026-12-05).
 *
 * Por que é intuitivo: a primeira coisa é a contagem de dias, em letra
 * grande. Depois duas perguntas, cada uma com as opções à vista: por quanto
 * tempo (com o desconto e o preço por mês escritos) e como pagar. O botão diz
 * o valor e a forma antes do clique. Pagamento em aberto aparece no lugar da
 * escolha, com o caminho para pagar e o "Já paguei".
 */
export default function RecargaAssinatura() {
  const r = useRecargaAssinatura();
  const [meses, setMeses] = useState(null);
  const [forma, setForma] = useState("");
  const [documento, setDocumento] = useState("");
  const [trocando, setTrocando] = useState(false);
  const [confirmarCancelar, setConfirmarCancelar] = useState(false);

  if (r.carregando) {
    return (
      <section className="recarga recarga--carregando" role="status">
        <LuLoaderCircle size={18} className="recarga__girando" aria-hidden="true" /> Conferindo seus dias de uso…
      </section>
    );
  }
  const s = r.situacao;
  if (!s) {
    return <section className="recarga"><p className="recarga__erro" role="alert">{r.erro || "Não deu para carregar sua assinatura agora."}</p></section>;
  }

  const dias = frasesDosDias(s.diasRestantes, s.vencimento);
  const precoCentavos = meses ? precoDoPeriodoCentavos(meses) : null;
  const recorrente = meses === 1 && forma === "cartao";
  const mostrarEscolha = s.vendaAberta && (!s.pendente || trocando);

  const pagar = async () => {
    const res = await r.pagar({ meses, forma, documento });
    if (res.ok) setTrocando(false);
  };

  return (
    <section className="recarga" aria-labelledby="recarga-titulo">
      <div className={`recarga__dias${s.diasRestantes != null && s.diasRestantes <= 5 ? " recarga__dias--atencao" : ""}`} role="status">
        <LuCalendarClock size={26} aria-hidden="true" />
        <div>
          <p className="recarga__dias-grande">{dias.grande}</p>
          {dias.pequena && <p className="recarga__dias-pequena">{dias.pequena}</p>}
        </div>
      </div>

      {s.renovacaoAutomatica && (
        <div className="recarga__renovacao">
          <LuRefreshCw size={16} aria-hidden="true" />
          <span>Renovação automática ligada: todo mês a mensalidade é cobrada no cartão.</span>
          {confirmarCancelar ? (
            <span className="recarga__confirmar">
              <button type="button" className="recarga__botao-secundario" onClick={() => setConfirmarCancelar(false)} disabled={r.enviando}>Manter</button>
              <button type="button" className="recarga__botao-perigo" disabled={r.enviando}
                onClick={async () => { await r.cancelarRenovacao(); setConfirmarCancelar(false); }}>
                Sim, cancelar
              </button>
            </span>
          ) : (
            <button type="button" className="recarga__botao-secundario" onClick={() => setConfirmarCancelar(true)}>Cancelar a renovação automática</button>
          )}
        </div>
      )}

      <h2 id="recarga-titulo" className="recarga__titulo">Adicionar dias de uso</h2>

      {!s.vendaAberta && (
        <p className="recarga__aviso">A compra de dias pelo sistema ainda não está ligada. Fale com a Kora para renovar.</p>
      )}

      {s.vendaAberta && s.pendente && !trocando && (
        <div className="recarga__pendente">
          <p>
            Pagamento em aberto: <b>{ROTULO_PERIODO[s.pendente.meses]}</b> no {NOME_DA_FORMA[s.pendente.forma]},{" "}
            <b>{formatarReais(s.pendente.valor)}</b>. Assim que o pagamento for aprovado, os dias entram sozinhos.
          </p>
          <div className="recarga__acoes">
            {s.pendente.urlPagamento && (
              <a className="recarga__botao" href={s.pendente.urlPagamento} target="_blank" rel="noopener noreferrer">
                <LuExternalLink size={16} aria-hidden="true" /> Abrir a página de pagamento
              </a>
            )}
            <button type="button" className="recarga__botao-secundario" onClick={r.conferir} disabled={r.enviando} aria-busy={r.enviando}>
              {r.enviando ? "Conferindo…" : "Já paguei, conferir"}
            </button>
            <button type="button" className="recarga__link" onClick={() => setTrocando(true)} disabled={r.enviando}>
              Escolher outro período ou forma
            </button>
          </div>
        </div>
      )}

      {mostrarEscolha && (
        <div className="recarga__escolha">
          <fieldset className="recarga__grupo">
            <legend>Por quanto tempo?</legend>
            <div className="recarga__periodos">
              {PERIODOS_ASSINATURA.map((p) => {
                const total = precoDoPeriodoCentavos(p.meses);
                return (
                  <label key={p.meses} className={`recarga__periodo${meses === p.meses ? " recarga__periodo--ativo" : ""}`}>
                    <input type="radio" name="recarga-meses" value={p.meses} checked={meses === p.meses} onChange={() => { setMeses(p.meses); r.limparErro(); }} />
                    <span className="recarga__periodo-nome">{p.rotulo}</span>
                    <span className="recarga__periodo-preco">{reais(total)}</span>
                    <span className="recarga__periodo-ajuda">
                      {p.desconto ? `${Math.round(p.desconto * 100)}% de desconto, ${reais(Math.round(total / p.meses))} por mês` : "Preço cheio"}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <fieldset className="recarga__grupo">
            <legend>Como quer pagar?</legend>
            <div className="recarga__formas">
              {FORMAS.map(({ id, rotulo, ajuda, Icone }) => (
                <label key={id} className={`recarga__forma${forma === id ? " recarga__forma--ativa" : ""}`}>
                  <input type="radio" name="recarga-forma" value={id} checked={forma === id} onChange={() => { setForma(id); r.limparErro(); }} />
                  <Icone size={20} aria-hidden="true" />
                  <span><b>{rotulo}</b><span>{id === "cartao" && meses === 1 ? "Cobrado todo mês, até você cancelar." : ajuda}</span></span>
                </label>
              ))}
            </div>
          </fieldset>

          {recorrente && (
            <p className="recarga__nota">
              Um mês no cartão vira renovação automática: a mensalidade é cobrada todo mês no cartão, até você cancelar aqui mesmo.
            </p>
          )}

          {!s.temCliente && (
            <label className="recarga__documento">
              <span>CPF ou CNPJ de quem paga</span>
              <input
                inputMode="numeric"
                value={formatarDocumento(documento, apenasDigitos(documento).length > 11 ? "cnpj" : "cpf")}
                onChange={(e) => { setDocumento(apenasDigitos(e.target.value).slice(0, 14)); r.limparErro(); }}
                aria-invalid={r.campoErro === "documento"}
                placeholder="Só para a cobrança"
              />
            </label>
          )}

          {r.erro && <p className="recarga__erro" role="alert">{r.erro}</p>}

          <div className="recarga__acoes">
            <button type="button" className="recarga__botao" onClick={pagar} disabled={!meses || !forma || r.enviando} aria-busy={r.enviando}>
              {r.enviando ? "Criando a cobrança…" : !meses || !forma ? "Escolha o tempo e a forma de pagar" : `Pagar ${reais(precoCentavos)} no ${NOME_DA_FORMA[forma]}`}
            </button>
            {trocando && (
              <button type="button" className="recarga__link" onClick={() => setTrocando(false)} disabled={r.enviando}>Voltar</button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
