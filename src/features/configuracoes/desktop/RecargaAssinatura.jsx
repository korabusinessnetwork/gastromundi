import { useEffect, useRef, useState } from "react";
import { LuQrCode, LuCreditCard, LuWallet, LuBarcode, LuLoaderCircle, LuExternalLink, LuRefreshCw, LuCalendarClock } from "react-icons/lu";
import { PERIODOS_ASSINATURA, precoDoPeriodoCentavos } from "@/features/cadastro/regras/pacote";
import { formatarDocumento, apenasDigitos } from "@/lib/documento";
import { formatarReais } from "@/lib/dinheiro";
import { useRecargaAssinatura } from "@/features/assinatura/hooks/useRecargaAssinatura";
import "./RecargaAssinatura.css";

const FORMAS = [
  { id: "pix", rotulo: "Pix", ajuda: "Aprovado na hora.", Icone: LuQrCode },
  { id: "cartao", rotulo: "Cartão de crédito", ajuda: "À vista.", Icone: LuCreditCard },
  { id: "debito", rotulo: "Débito", ajuda: "Pago na página do Asaas.", Icone: LuWallet },
  { id: "boleto", rotulo: "Boleto", ajuda: "Os dias entram quando o banco compensar, em até 3 dias úteis.", Icone: LuBarcode },
];
const NOME_DA_FORMA = { pix: "Pix", cartao: "cartão de crédito", debito: "débito", boleto: "boleto" };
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
export default function RecargaAssinatura({ aoFicarEmDia } = {}) {
  const r = useRecargaAssinatura();
  // Na tela de bloqueio: quando os dias passam de vencidos para em dia (o
  // pagamento caiu), avisa uma vez só. Só a VIRADA conta, nunca o primeiro
  // carregamento, para nenhuma diferença de relógio virar recarga em laço.
  const diasAntes = useRef(null);
  const diasAgora = r.situacao?.diasRestantes ?? null;
  useEffect(() => {
    if (diasAgora == null) return;
    const antes = diasAntes.current;
    diasAntes.current = diasAgora;
    if (aoFicarEmDia && antes != null && antes < 0 && diasAgora >= 0) aoFicarEmDia();
  }, [diasAgora, aoFicarEmDia]);
  const [meses, setMeses] = useState(null);
  const [forma, setForma] = useState("");
  const [documento, setDocumento] = useState("");
  const [trocando, setTrocando] = useState(false);
  const [confirmarCancelar, setConfirmarCancelar] = useState(false);
  const [confirmarCancelamento, setConfirmarCancelamento] = useState(false);
  const [resultadoCancelamento, setResultadoCancelamento] = useState(null);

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
            s.cancelamento?.podeCancelar && (
              <button type="button" className="recarga__botao-secundario" onClick={() => setConfirmarCancelar(true)}>Cancelar a renovação automática</button>
            )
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

      {/* Cancelar (pedido do dono, 2026-12-06): até 7 dias úteis depois do
          pagamento devolve o dinheiro; depois, só desliga a renovação. A frase
          diz qual dos dois vale ANTES do clique. Só o dono vê. */}
      {(s.vendaAberta || resultadoCancelamento) && s.cancelamento?.podeCancelar && (s.cancelamento.temAlgo !== false || resultadoCancelamento) && (
        <div className="recarga__cancelar">
          <h3 className="recarga__cancelar-titulo">Cancelar a assinatura</h3>
          {resultadoCancelamento ? (
            <p className="recarga__nota" role="status">{resultadoCancelamento}</p>
          ) : (
            <>
              <p className="recarga__nota">
                {s.cancelamento.devolve
                  ? `Você pagou há menos de 7 dias úteis. Ao cancelar, devolvemos ${formatarReais(s.cancelamento.valorDevolvido)} e os dias desse pagamento saem da assinatura. Dá para devolver até ${new Date(`${s.cancelamento.prazoDevolucao}T12:00:00`).toLocaleDateString("pt-BR")}.`
                  : `Ao cancelar, nenhuma cobrança nova é feita. O sistema continua funcionando até ${s.vencimento ? new Date(`${s.vencimento}T12:00:00`).toLocaleDateString("pt-BR") : "o fim do período pago"}, que já está pago. A devolução só existe até 7 dias úteis depois do pagamento.`}
              </p>
              {confirmarCancelamento ? (
                <span className="recarga__confirmar">
                  <button type="button" className="recarga__botao-secundario" onClick={() => setConfirmarCancelamento(false)} disabled={r.enviando}>Manter a assinatura</button>
                  <button type="button" className="recarga__botao-perigo" disabled={r.enviando} aria-busy={r.enviando}
                    onClick={async () => {
                      const res = await r.cancelarAssinatura();
                      setConfirmarCancelamento(false);
                      if (res.ok) {
                        const partes = [res.devolvido > 0
                          ? `Assinatura cancelada. Devolvemos ${formatarReais(res.devolvido)}; o dinheiro volta pela mesma forma de pagamento.`
                          : "Assinatura cancelada. Nenhuma cobrança nova será feita, e o sistema funciona até o fim do período já pago."];
                        if (res.naoDevolvido > 0) {
                          partes.push(`A devolução de ${formatarReais(res.naoDevolvido)} não foi aceita pelo meio de pagamento agora. Nada foi cobrado de novo; fale com a Kora para receber esse valor.`);
                        }
                        setResultadoCancelamento(partes.join(" "));
                      }
                    }}>
                    {r.enviando ? "Cancelando…" : s.cancelamento.devolve ? "Sim, cancelar e devolver" : "Sim, cancelar"}
                  </button>
                </span>
              ) : (
                <button type="button" className="recarga__link recarga__link--perigo" onClick={() => setConfirmarCancelamento(true)}>
                  Cancelar a assinatura
                </button>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
