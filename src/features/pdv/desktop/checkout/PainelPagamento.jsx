import { useState } from "react";
import { LuX, LuUsers, LuRepeat, LuLoaderCircle, LuQrCode } from "react-icons/lu";
import ClienteFiadoSelector from "../ClienteFiadoSelector";
// TD015: no split, cada entrada de pagamento é adicionada e removida do meio da
// lista, e cada uma carrega estado próprio de tela (o método selecionado, o campo de
// valor com foco). A chave não pode ser a posição. O `uid` vive só no state daqui:
// `buildPayloadPagamentos` e `buildPrintPagamentos` montam campo a campo, então ele
// não chega à venda nem ao cupom.
import TecladoNumerico from "./TecladoNumerico";
import CampoDinheiro from "@/components/shared/CampoDinheiro";
import QrPix from "@/features/pdv/pix/QrPix";
import CarregandoQrPix from "@/features/pdv/pix/CarregandoQrPix";
import { sugestoesDeNotas } from "@/features/pdv/regras/dinheiroRapido";
import { ehTelaDeToque } from "@/lib/telaDeToque";
import { formatarReais } from "@/lib/dinheiro";
import { textoParaEditar } from "@/lib/dinheiroDigitado";

// Sem o Pix com QR Code (sem chave cadastrada), o painel cobra como sempre.
const PIX_SEM_QR = { codigoDe: () => null, nome: null, carregando: false, daCopia: false, convidar: false };

// Painel de pagamento: métodos, valores, troco, divisão e o botão de confirmar.
// `pix` vem do gancho useCobrancaPix (rodada 230): o código do QR de cada valor.
export default function PainelPagamento({ tela, pix = PIX_SEM_QR }) {
  const {
    pagamentos, showDivisor, setShowDivisor, nPessoas, setNPessoas, confirmando, erroConfirmar, clienteFiado, setClienteFiado, currentUser, METODOS, itensVisiveis, total, isSplit, singleMetodo, singleRecebido, singleTroco, faltaAlocar, usaFiado, metodoIndisponivelOffline, tefOffline, dinheiroInsuficiente, faltaEmDinheiro, podeConfirmar, contaIlegivel = null, ajusteAplicadoErro, valorIlegivel = false, updatePagamento, removePagamento, addPagamento, dividirPagamento, voltarParaUnico, handleConfirm,
  } = tela;
  // Tela de toque: teclado próprio do caixa, sem abrir o do aparelho por cima.
  const toque = ehTelaDeToque();
  // Pix com QR Code: o código do valor exato, ou null (outro método, sem chave
  // cadastrada, conta zerada), e aí nada muda na tela.
  const codigoDaConta = !isSplit && singleMetodo === "pix" ? pix.codigoDe(total) : null;
  const codigoDaParte = (p) => (p.metodo === "pix" ? pix.codigoDe(p.valor) : null);
  // Na conta dividida, um QR Code aberto por vez: dois na tela confundiriam qual
  // cliente lê qual.
  const [parteComQr, setParteComQr] = useState(null);
  // O botão diz o que vai acontecer no momento do compromisso: quanto e como.
  // Com o QR Code na tela, quem confirma é a pessoa que viu o dinheiro entrar.
  const metodoEscolhido = METODOS.find((m) => m.id === singleMetodo);
  const rotuloConfirmar = contaIlegivel
    ? "Receber"
    : isSplit
    ? `${pagamentos.some(codigoDaParte) ? "Recebi" : "Receber"} ${formatarReais(total)} em ${pagamentos.length} pagamentos`
    : codigoDaConta
    ? `Recebi o Pix de ${formatarReais(total)}`
    : metodoEscolhido
    ? `Receber ${formatarReais(total)} · ${metodoEscolhido.label}`
    : `Receber ${formatarReais(total)}`;
  // Depois da escolha, a grade recolhe numa linha com a forma escolhida e o
  // botão Trocar: sobra espaço para o troco, o cliente do fiado e o confirmar,
  // e a escolha fica sempre à vista com o nome. Sem internet com a maquininha
  // escolhida, a grade fica aberta, porque a próxima ação é trocar.
  const [trocando, setTrocando] = useState(false);
  const escolhido = METODOS.find(m => m.id === singleMetodo);
  // Na conta dividida, o troco, a falta e o quanto falta dividir só fazem conta
  // com o valor de cada parte escrito como valor (ajuste 3 da revisão da rodada
  // 330): com uma parte ilegível, a tela mostrava "Falta: R$ 0,00" e contava a
  // parte como R$ 0, enquanto o Confirmar já estava travado por ela. O que vale
  // nesse caso é a frase junto do campo e o aviso do botão.
  const partesLegiveis = pagamentos.every(p => Number.isFinite(p.valor));
  const gradeAberta = !escolhido || trocando || tefOffline;
  return (
    <div className="checkout-view__pagamento">
      {/* Header da sidebar */}
      <div className="checkout-view__pagamento-header">
        <div className="checkout-view__pagamento-topo">
          <div className="checkout-view__pagamento-titulo">
            Forma de Pagamento
          </div>
          {isSplit ? (
            <button
              onClick={voltarParaUnico}
              className="checkout-view__btn-pagamento-unico"
            >
              Pagamento único
            </button>
          ) : (
            <button
              onClick={() => setShowDivisor(v => !v)}
              className={`checkout-view__btn-divisor${showDivisor ? " checkout-view__btn-divisor--ativo" : ""}`}
            >
              <LuUsers size={14} /> Dividir pagamento
            </button>
          )}
        </div>
        <div className="checkout-view__pagamento-subtitulo">
          {isSplit ? `${pagamentos.length} pagamentos · ${formatarReais(total)} total` : "Selecione como o cliente vai pagar"}
        </div>

        {/* Stepper inline */}
        {showDivisor && !isSplit && (
          <div className="checkout-view__stepper">
            <span className="checkout-view__stepper-label">Dividir entre</span>
            <div className="checkout-view__stepper-controles">
              <button
                onClick={() => setNPessoas(n => Math.max(2, n - 1))}
                className={`checkout-view__stepper-btn checkout-view__stepper-btn--divisor${nPessoas <= 2 ? " checkout-view__stepper-btn--limite" : ""}`}
              >−</button>
              <span className="checkout-view__stepper-valor">{nPessoas}</span>
              <button aria-label="Aumentar"
                onClick={() => setNPessoas(n => Math.min(10, n + 1))}
                className={`checkout-view__stepper-btn checkout-view__stepper-btn--divisor${nPessoas >= 10 ? " checkout-view__stepper-btn--limite" : ""}`}
              >+</button>
            </div>
            <span className="checkout-view__stepper-unidade">pessoas</span>
            <span className="checkout-view__stepper-estimativa">
              ≈ {formatarReais((total / nPessoas))} cada
            </span>
            <button
              onClick={() => dividirPagamento(nPessoas)}
              className="checkout-view__btn-dividir"
            >
              Dividir
            </button>
          </div>
        )}
      </div>

      {/* Conteúdo: lista (split) ou grid (single) */}
      {isSplit ? (
        /* ── Modo split: lista de entradas ── */
        <div className="checkout-view__split-lista">
          <div className="checkout-view__ajuda">
            Escolha a forma e o valor de cada parte. A soma das partes tem que fechar o total.
          </div>
          {pagamentos.map((p, idx) => {
            const trocoP = p.metodo === "dinheiro" ? (p.recebido || 0) - p.valor : 0;
            const codigo = codigoDaParte(p);
            const qrAberto = Boolean(codigo) && parteComQr === p.uid;
            return (
              <div key={p.uid} className={`checkout-view__split-item${p.metodo ? " checkout-view__split-item--escolhido" : ""}`}>
                {/* Linha 1: método + valor + remover. O valor é o campo de
                    dinheiro (rodada 330), e a frase do valor ilegível vem
                    debaixo da linha inteira. */}
                <CampoDinheiro
                  valor={p.valor === 0 ? "" : p.valor}
                  onValor={v => updatePagamento(idx, { valor: v === null ? 0 : v })}
                  aria-label={`Valor do pagamento ${idx + 1}`}
                  className="checkout-view__split-input"
                >
                {(campoValor, avisoValor) => (<>
                <div className="checkout-view__split-linha">
                  <div className="checkout-view__split-metodos">
                    {METODOS.map(m => {
                      const indisponivel = metodoIndisponivelOffline(m.id);
                      return (
                        <button
                          key={m.id}
                          onClick={() => {
                            // Trocar o método da parte zera o recebido, como no
                            // pagamento único (ajuste 1 da revisão da rodada 330):
                            // o recebido é só do dinheiro. Tocar de novo no
                            // método já escolhido não apaga o que foi digitado.
                            updatePagamento(idx, p.metodo === m.id ? { metodo: m.id } : { metodo: m.id, recebido: 0 });
                            if (m.id === "pix") setParteComQr(p.uid);
                          }}
                          disabled={indisponivel}
                          className={`checkout-view__chip-metodo${p.metodo === m.id ? " checkout-view__chip-metodo--ativo" : ""}`}
                          title={indisponivel ? "A maquininha de cartão não funciona sem internet" : undefined}
                        >
                          {m.label}{indisponivel ? " · sem internet" : ""}
                        </button>
                      );
                    })}
                  </div>
                  <div className="checkout-view__split-valor-wrap">
                    <span className="checkout-view__input-prefixo">R$</span>
                    {campoValor}
                  </div>
                  <button aria-label="Remover"
                    onClick={() => removePagamento(idx)}
                    className="checkout-view__btn-remover-split"
                  >
                    <LuX size={16} />
                  </button>
                </div>
                {avisoValor}
                </>)}
                </CampoDinheiro>

                {/* Linha 2: dinheiro → recebido + troco */}
                {p.metodo === "dinheiro" && (
                  <CampoDinheiro
                    valor={p.recebido === 0 ? "" : p.recebido}
                    onValor={v => updatePagamento(idx, { recebido: v === null ? 0 : v })}
                    aria-label={`Recebido no pagamento ${idx + 1}`}
                    placeholder={textoParaEditar(p.valor)}
                    className="checkout-view__recebido-input"
                  >
                  {(campoRecebido, avisoRecebido) => (<>
                  <div className="checkout-view__split-recebido">
                    <span className="checkout-view__recebido-label">Recebido:</span>
                    <div className="checkout-view__recebido-campo">
                      <span className="checkout-view__input-prefixo">R$</span>
                      {campoRecebido}
                    </div>
                    {(p.recebido || 0) > 0 && Number.isFinite(p.valor) && (
                      <span className={`checkout-view__split-troco checkout-view__split-troco--${trocoP >= 0 ? "troco" : "falta"}`}>
                        {trocoP >= 0 ? "Troco" : "Falta"}: {formatarReais(Math.abs(trocoP))}
                      </span>
                    )}
                  </div>
                  {avisoRecebido}
                  </>)}
                  </CampoDinheiro>
                )}

                {/* Linha 2: Pix → o QR Code do valor desta parte */}
                {codigo && (
                  <button
                    type="button"
                    onClick={() => setParteComQr(qrAberto ? null : p.uid)}
                    aria-expanded={qrAberto}
                    className="checkout-view__btn-qr-parte"
                  >
                    <LuQrCode size={18} aria-hidden="true" />
                    {qrAberto ? "Esconder QR Code" : `Mostrar QR Code de ${formatarReais(p.valor)}`}
                  </button>
                )}
                {qrAberto && (
                  <QrPix codigo={codigo} valor={p.valor} nome={pix.nome} daCopia={pix.daCopia} titulo={`Pagamento ${idx + 1} de ${pagamentos.length}`} />
                )}
                {pix.carregando && p.metodo === "pix" && p.valor > 0 && parteComQr === p.uid && <CarregandoQrPix />}
              </div>
            );
          })}

          {/* Quanto falta dividir, ou quanto passou */}
          {partesLegiveis && Math.abs(faltaAlocar) >= 0.005 && (
            <div className={`checkout-view__falta-alocar checkout-view__falta-alocar--${faltaAlocar > 0 ? "falta" : "excede"}`}>
              <span className="checkout-view__falta-label">
                {faltaAlocar > 0 ? "Ainda falta dividir" : "Passou do total em"}
              </span>
              <span className="checkout-view__falta-valor">
                {formatarReais(Math.abs(faltaAlocar))}
              </span>
            </div>
          )}

          {/* + Adicionar outro */}
          {pagamentos.length < 10 && (
            <button
              onClick={addPagamento}
              className="checkout-view__btn-adicionar-outro"
            >
              + Adicionar outro
            </button>
          )}
        </div>
      ) : (
        /* ── Modo single: grid original ── */
        <div className="checkout-view__single">
          {gradeAberta ? (
          <div className="checkout-view__metodos-grid" style={{
            "--metodos-colunas": METODOS.length === 1 ? "1fr" : "1fr 1fr",
            "--metodos-linhas": Math.ceil(METODOS.length / 2),
          }}>
            {METODOS.map(m => {
              const ativo = singleMetodo === m.id;
              const indisponivel = metodoIndisponivelOffline(m.id);
              return (
                <button
                  key={m.id}
                  onClick={() => { updatePagamento(0, { metodo: m.id, recebido: 0 }); setTrocando(false); }}
                  disabled={indisponivel}
                  className={`checkout-view__metodo-card${ativo ? " checkout-view__metodo-card--ativo" : ""}`}
                  title={indisponivel ? "A maquininha de cartão não funciona sem internet" : undefined}
                >
                  <div className="checkout-view__metodo-icone">
                    <m.Icon size={24} />
                  </div>
                  {m.label}{indisponivel && (
                    <span className="checkout-view__metodo-offline-nota">sem internet</span>
                  )}
                </button>
              );
            })}
          </div>
          ) : (
            <div className="checkout-view__metodo-escolhido">
              <div className="checkout-view__metodo-icone">
                <escolhido.Icon size={22} />
              </div>
              <span className="checkout-view__metodo-escolhido-nome">{escolhido.label}</span>
              <button
                type="button"
                onClick={() => setTrocando(true)}
                className="checkout-view__btn-trocar-metodo"
              >
                <LuRepeat size={16} /> Trocar
              </button>
            </div>
          )}

          {codigoDaConta && !gradeAberta && <QrPix codigo={codigoDaConta} valor={total} nome={pix.nome} daCopia={pix.daCopia} />}
          {pix.carregando && singleMetodo === "pix" && total > 0 && !gradeAberta && <CarregandoQrPix />}

          {singleMetodo === "dinheiro" && (
            <div className="checkout-view__troco">
              <label className="checkout-view__troco-label" htmlFor="checkout-valor-recebido">
                Valor recebido <span className="checkout-view__troco-opcional">(para calcular o troco)</span>
              </label>
              {/* Notas que o cliente costuma entregar: um toque resolve a
                  maioria das vendas em dinheiro, sem digitar nada. */}
              <div className="checkout-view__notas" role="group" aria-label="Valores rápidos">
                {sugestoesDeNotas(total).map((valor, i) => (
                  <button
                    key={valor}
                    type="button"
                    onClick={() => updatePagamento(0, { recebido: valor })}
                    aria-pressed={singleRecebido === valor}
                    className={`checkout-view__nota${singleRecebido === valor ? " checkout-view__nota--ativa" : ""}`}
                  >
                    {i === 0 ? "Valor exato" : formatarReais(valor)}
                  </button>
                ))}
              </div>
              <CampoDinheiro
                id="checkout-valor-recebido"
                autoFocus={!toque}
                readOnly={toque}
                inputMode={toque ? "none" : "decimal"}
                valor={singleRecebido === 0 ? "" : singleRecebido}
                onValor={v => updatePagamento(0, { recebido: v === null ? 0 : v })}
                placeholder={textoParaEditar(total)}
                className="checkout-view__troco-input"
              >
                {(campo, aviso) => (
                  <>
                    <div className="checkout-view__troco-input-wrap">
                      <span className="checkout-view__troco-prefixo">
                        R$
                      </span>
                      {campo}
                    </div>
                    {aviso}
                  </>
                )}
              </CampoDinheiro>
              {toque && (
                <TecladoNumerico valor={singleRecebido} onMudar={(v) => updatePagamento(0, { recebido: v })} />
              )}

              {singleRecebido > 0 && (
                <div className={`checkout-view__troco-resultado checkout-view__troco-resultado--${singleTroco >= 0 ? "troco" : "falta"}`}>
                  <span className="checkout-view__troco-resultado-label">
                    {singleTroco >= 0 ? "Troco" : "Falta"}
                  </span>
                  <span className="checkout-view__troco-resultado-valor">
                    {formatarReais(Math.abs(singleTroco))}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="checkout-view__rodape-confirmar">
        {usaFiado && (
          <div className="checkout-view__fiado">
            <div className="checkout-view__label-fiado">
              Cliente do fiado
            </div>
            <ClienteFiadoSelector
              cliente={clienteFiado}
              onSelecionar={setClienteFiado}
              usuario={currentUser?.username}
            />
          </div>
        )}
        {pix.convidar && pagamentos.some(p => p.metodo === "pix") && (
          <div className="checkout-view__ajuda">
            Quer mostrar um QR Code com o valor certo? Cadastre a chave Pix em Configurações, Meios de Pagamento.
          </div>
        )}
        {erroConfirmar && (
          <div className="checkout-view__aviso-confirmar checkout-view__aviso-confirmar--erro" role="alert">
            {erroConfirmar}
          </div>
        )}
        {!podeConfirmar && (
          <div className="checkout-view__aviso-confirmar">
            {contaIlegivel
              ? contaIlegivel
              : itensVisiveis.length === 0
              ? "Todos os itens foram removidos, volte para a comanda"
              : ajusteAplicadoErro
              ? `${ajusteAplicadoErro} Volte e ajuste o desconto.`
              : valorIlegivel
              ? "Confira o valor digitado: o aviso está junto do campo."
              : tefOffline
              ? "Sem internet: a maquininha de cartão não funciona. Troque para dinheiro, Pix ou outro método, a venda fica guardada e sobe quando a conexão voltar."
              : usaFiado && !clienteFiado
              ? "Busque ou cadastre o cliente do fiado acima"
              : dinheiroInsuficiente
              ? `Faltam ${formatarReais(faltaEmDinheiro)} em dinheiro, corrija o valor recebido ou divida o pagamento`
              : isSplit
              ? Math.abs(faltaAlocar) >= 0.015
                ? `Distribua os ${formatarReais(Math.abs(faltaAlocar))} restantes`
                : "Selecione a forma de cada pagamento"
              : "Selecione a forma de pagamento acima"}
          </div>
        )}
        <button
          onClick={handleConfirm}
          disabled={!podeConfirmar || confirmando}
          data-atalho="F9"
          aria-keyshortcuts="F9"
          className={`checkout-view__btn-confirmar${podeConfirmar ? " checkout-view__btn-confirmar--pode" : ""}`}
        >
          {confirmando
            ? <span className="checkout-view__btn-confirmar-processando">
                <LuLoaderCircle size={20} aria-hidden="true" className="checkout-view__girando" />
                Registrando o pagamento, não feche a tela
              </span>
            : <>✓ {rotuloConfirmar} <kbd className="gm-atalho" aria-hidden="true">F9</kbd></>}
        </button>
      </div>
    </div>
  );
}
