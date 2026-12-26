import { LuArmchair, LuArrowLeft, LuArrowLeftRight, LuPlus, LuX, LuChartBar, LuPencil, LuScanBarcode, LuUser } from "react-icons/lu";
import { FEATURE_BARCODE_SCANNER } from "@/constants/features";
import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";
import AvisoFaltaConfigurar from "@/features/configuracoes/desktop/AvisoFaltaConfigurar";
import AvisoPrimeirosPassos from "@/features/configuracoes/desktop/AvisoPrimeirosPassos";

// Cabeçalho da Frente de Caixa: título, saldo do dia, nova comanda, alertas e abas.
export default function CabecalhoPdv({ tela, guia, abrirCaixa, contasPedidas = 0, mesasChamando = "" }) {
  const {
    mode, selected, cartItems, toast, barcodeInputOpen, setBarcodeInputOpen, barcodeValue, setBarcodeValue, barcodeFeedback, setBarcodeFeedback, caixaAberto, setShowNova, setNomeComanda, setConfirmCancelar, setConfirmCancelarMotivo, setShowSaldo, setSaldoSenha, setSaldoSenhaErro, setSaldoAutorizado, setSaldoSenhaVis, setShowCancelarComanda, setCancelarSenha, setCancelarSenhaErro, setCancelarErro, setCancelarMotivo, abrirTransferir, sz, isCel, emPainel, abertas, abrirEditarMesa, abrirClienteComanda, pedirVoltar, handleBarcodeScan,
  } = tela;
  const qtdALancar = cartItems.reduce((soma, item) => soma + (Number(item.qty) || 0), 0);
  return (
        // Faixa de topo compacta: header + alerta + abas + busca empilhados
        // comiam ~240px antes do primeiro card. Cada bloco perdeu altura sem
        // perder alvo de toque (os espaços estão no PDVView.css).
        <div className={`pdv__header${emPainel ? " pdv__header--painel" : ""}${isCel ? " pdv__header--celular" : ""}`}>
          {/* Esquerda: título / voltar */}
          <div className="pdv__header-esq">
            {mode === "pedido" && (
              <button
                onClick={pedirVoltar}
                className="pdv__voltar-btn"
              >
                <LuArrowLeft size={16} /> Voltar
              </button>
            )}
            <div className="pdv__header-info">
              <div className="pdv__header-titulos">
                <div className="pdv__titulo">
                  {mode === "pedido" ? fmtComanda(selected?.comanda) : "Frente de Caixa"}
                </div>
                <div className="pdv__subtitulo">
                  {mode === "pedido"
                    ? <>
                        {selected?.mesa && <span className="pdv__subtitulo-mesa"><LuArmchair size={13} aria-hidden="true" className="pdv__subtitulo-mesa-icone" /> Mesa {selected.mesa}{selected?.apelido ? ` · ${selected.apelido}` : ""} ·</span>}
                        {qtdALancar === 0 ? "Nenhum item a lançar" : `${qtdALancar} ${qtdALancar === 1 ? "item" : "itens"} a lançar`}
                      </>
                    : `${abertas.length} comanda${abertas.length !== 1 ? "s" : ""} em aberto${contasPedidas > 0 ? ` · ${contasPedidas} ${contasPedidas === 1 ? "pediu" : "pediram"} a conta` : ""}${mesasChamando ? ` · ${mesasChamando}` : ""}`}
                </div>
              </div>
              {emPainel && (
                <button
                  onClick={() => { setShowSaldo(true); setSaldoSenha(""); setSaldoSenhaErro(""); setSaldoAutorizado(false); setSaldoSenhaVis(false); }}
                  title="Saldo do dia"
                  className="pdv__saldo-btn"
                >
                  <LuChartBar size={15} /> Saldo do dia
                </button>
              )}
              {/* Estabelecimento novo vê os Primeiros passos; depois da
                  primeira venda, dono e gerente veem o que falta configurar
                  sem sair do caixa. Um de cada vez, no mesmo lugar. */}
              {emPainel && guia.mostra && (
                <AvisoPrimeirosPassos
                  guia={guia}
                  comandasAbertas={abertas.length}
                  acoes={{ "abrir-caixa": abrirCaixa, "nova-comanda": () => { setShowNova(true); setNomeComanda(""); } }}
                />
              )}
              {emPainel && !guia.mostra && !guia.verificando && <AvisoFaltaConfigurar />}
            </div>
          </div>

          {/* Centro: vazio (só no grid do desktop; no celular não vira linha em branco) */}
          {!isCel && <div />}

          {/* Direita: ações */}
          <div className="pdv__header-acoes">
          {/* Toast inline — visível no mapa/lista após lançar */}
          {emPainel && (
            <div role="status" aria-live="polite" className={`pdv__toast${toast ? " pdv__toast--visivel" : ""}`}>
              {toast && "✓ Pedido lançado!"}
            </div>
          )}
          {emPainel && (
            <button
              onClick={() => { setShowNova(true); setNomeComanda(""); }}
              disabled={!caixaAberto}
              className="pdv__nova-comanda-btn"
            >
              <LuPlus size={sz.fontBase} /> Nova comanda
            </button>
          )}

          {mode === "pedido" && (() => {
            const itensLancados = Array.isArray(selected?.items) ? selected.items : [];
            return (
              <div className="pdv__acoes-pedido">

                {/* ── Barcode scanner UI (FEATURE_BARCODE_SCANNER) ── */}
                {FEATURE_BARCODE_SCANNER && (
                  <div className="pdv__barcode-bloco">
                    <div className="pdv__barcode-linha">
                      {/* Feedback inline */}
                      {barcodeFeedback && (
                        <span className={`pdv__barcode-feedback pdv__barcode-feedback--${barcodeFeedback === "ok" ? "ok" : "erro"}`}>
                          {barcodeFeedback === "ok" ? "✓ Item adicionado" : "Código não encontrado"}
                        </span>
                      )}
                      {/* Botão toggle scanner */}
                      <button
                        type="button"
                        onClick={() => { setBarcodeInputOpen(v => !v); setBarcodeValue(""); setBarcodeFeedback(null); }}
                        title="Scanner de código de barras"
                        className={`pdv__scanner-btn${barcodeInputOpen ? " pdv__scanner-btn--aberto" : ""}`}
                      >
                        <LuScanBarcode size={16} />
                        Scanner
                      </button>
                    </div>
                    {/* Campo de input manual — colapsável */}
                    {barcodeInputOpen && (
                      <div className="pdv__barcode-campo">
                        <input
                          autoFocus
                          type="text"
                          value={barcodeValue}
                          onChange={e => setBarcodeValue(e.target.value)}
                          onKeyDown={e => { if (e.key === "Enter") { handleBarcodeScan(barcodeValue.trim()); } }}
                          placeholder="Digite ou escaneie o código..."
                          maxLength={64}
                          className="pdv__barcode-input"
                        />
                        <button
                          type="button"
                          onClick={() => handleBarcodeScan(barcodeValue.trim())}
                          className={`pdv__barcode-ok-btn${barcodeValue.trim() ? " pdv__barcode-ok-btn--ativo" : ""}`}
                        >
                          OK
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Botão Editar Mesa — sempre visível no modo pedido */}
                <button
                  onClick={abrirEditarMesa}
                  title="Editar mesa e apelido"
                  className="pdv__acao-btn pdv__acao-btn--neutro"
                >
                  <LuPencil size={sz.fontBase - 2} />
                  {selected?.mesa ? `Mesa ${selected.mesa}` : "Mesa"}
                </button>

                {/* Botão Cliente — vincula um cliente cadastrado à comanda */}
                <button
                  onClick={abrirClienteComanda}
                  title="Vincular cliente à comanda"
                  className={`pdv__acao-btn pdv__acao-btn--cliente${selected?.cliente_id ? " pdv__acao-btn--cliente-vinculado" : ""}`}
                >
                  <LuUser size={sz.fontBase - 2} />
                  <span className="pdv__acao-btn-texto">
                    {selected?.cliente_nome ? selected.cliente_nome : "Cliente"}
                  </span>
                </button>

                {itensLancados.length > 0 ? (
                  <>
                  <button
                    onClick={abrirTransferir}
                    className="pdv__acao-btn pdv__acao-btn--neutro"
                  >
                    <LuArrowLeftRight size={sz.fontBase - 1} /> Transferir
                  </button>
                  <button
                    onClick={() => { setShowCancelarComanda(true); setCancelarSenha(""); setCancelarSenhaErro(""); setCancelarErro(""); setCancelarMotivo(""); }}
                    className="pdv__acao-btn pdv__acao-btn--cancelar"
                  >
                    <LuX size={sz.fontBase - 1} /> Cancelar comanda
                  </button>
                  </>
                ) : (
                  <button
                    onClick={() => { setConfirmCancelar(true); setConfirmCancelarMotivo(""); }}
                    className="pdv__acao-btn pdv__acao-btn--cancelar"
                  >
                    <LuX size={sz.fontBase - 1} /> Cancelar comanda
                  </button>
                )}
              </div>
            );
          })()}
          </div>
        </div>
  );
}
