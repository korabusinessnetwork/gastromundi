import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { useEffect, useState } from "react";
import {
  LuPhone, LuMapPin, LuX, LuCircleAlert, LuBadgeCheck, LuArrowLeft, LuPencil, LuTrash2, LuCake } from "react-icons/lu";
import {
  buscarHistoricoCliente, registrarPagamentoFiado, calcularSaldoDevedor, contasDeFiadoEmAberto, anonimizarCliente, registrarAcessoDocumento,
  mensagemDaExclusaoRecusada,
} from "@/features/clientes/dados/clientes";
import { formatarTelefone } from "@/lib/telefone";
import DocumentoProtegido from "@/components/shared/DocumentoProtegido";
import { rotuloDiaBR } from "@/utils/datas";
import { rotuloAniversario } from "@/features/clientes/dados/clientes";
import SeloOrigem from "./SeloOrigem";

import { formatarReais } from "@/lib/dinheiro";
export default function ClienteDetalhe({ cliente, usuario, podeExcluir, podeVerDocumento, onClose, onEditar, onExcluido }) {
  const [vendas, setVendas] = useState([]);
  const [lancamentosFiado, setLancamentosFiado] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(null);
  const [confirmandoId, setConfirmandoId] = useState(null);
  const [baixando, setBaixando] = useState(false);
  const [erroBaixa, setErroBaixa] = useState(null);
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [erroExclusao, setErroExclusao] = useState(null);

  const carregar = async () => {
    setCarregando(true);
    setErro(null);
    const { vendas: v, lancamentosFiado: l, error } = await buscarHistoricoCliente(cliente.id);
    setCarregando(false);
    if (error) { setErro("Não foi possível carregar o histórico agora."); return; }
    setVendas(v);
    setLancamentosFiado(l);
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps -- o histórico recarrega quando troca o cliente aberto; `carregar` é recriada a cada renderização
  useEffect(() => { carregar(); }, [cliente.id]);

  const saldoDevedor = calcularSaldoDevedor(lancamentosFiado);
  const contasEmAberto = contasDeFiadoEmAberto(lancamentosFiado);

  const handleConfirmarPagamento = async (lancamentoId) => {
    if (baixando) return;
    setBaixando(true);
    setErroBaixa(null);
    const { error } = await registrarPagamentoFiado(lancamentoId, usuario);
    setBaixando(false);
    setConfirmandoId(null);
    if (error) { setErroBaixa("Não foi possível registrar o pagamento agora."); return; }
    await carregar();
  };

  // Cliente que ainda deve não pode ser excluído: a conta em aberto ficaria
  // pendurada num cadastro sem nome nem telefone e ninguém mais cobraria.
  // Primeiro recebe, depois exclui. Rodada 280 (TD068): o fiado só conta como
  // conferido com o histórico carregado e lido sem erro. Antes, enquanto ele
  // carregava ou quando a leitura falhava, o saldo era zero e o "Sim, excluir"
  // aparecia. O banco confere de novo (excluir_cliente).
  const fiadoConferido = !carregando && !erro;
  const exclusaoBloqueadaPorFiado = fiadoConferido && saldoDevedor > 0;
  const exclusaoLiberada = fiadoConferido && saldoDevedor <= 0;

  const handleExcluir = async () => {
    if (excluindo || !exclusaoLiberada) return;
    setExcluindo(true);
    setErroExclusao(null);
    const { error } = await anonimizarCliente(cliente.id, usuario);
    setExcluindo(false);
    if (error) { setErroExclusao(mensagemDaExclusaoRecusada(error)); return; }
    onExcluido?.(cliente.id);
  };

  const textoDaExclusao = carregando
    ? "Conferindo se este cliente tem fiado em aberto..."
    : erro
      ? "Não deu para conferir se este cliente tem fiado em aberto, então ele não pode ser excluído agora. Feche a ficha e abra de novo para tentar."
      : exclusaoBloqueadaPorFiado
        ? `Este cliente ainda deve ${formatarReais(saldoDevedor)} de fiado. Registre o pagamento das contas em aberto antes de excluir.`
        : "Os dados pessoais (telefone, documento, endereço, data de nascimento e observações) são apagados e o cliente sai das listas. As vendas e os lançamentos já registrados continuam no sistema, sem identificação. Não dá para desfazer.";

  return (
    <div
      {...fecharAoClicarFora(onClose)}
      className="clientes-view__overlay"
    >
      <div className="cliente-detalhe__modal">

        {/* Header */}
        <div className="cliente-detalhe__header">
          <button aria-label="Voltar" onClick={onClose} className="cliente-detalhe__btn-icone">
            <LuArrowLeft size={18} />
          </button>
          <div className="cliente-detalhe__identificacao">
            <div className="cliente-detalhe__nome-linha">
              <div className="cliente-detalhe__nome">{cliente.nome}</div>
              <SeloOrigem cliente={cliente} />
            </div>
            <div className="cliente-detalhe__contato">
              {cliente.telefone && <span><LuPhone size={12} className="cliente-detalhe__icone-contato" /> {formatarTelefone(cliente.telefone)}</span>}
              {rotuloAniversario(cliente) && <span><LuCake size={12} className="cliente-detalhe__icone-contato" /> {rotuloAniversario(cliente)}</span>}
              {cliente.documento && (
                <DocumentoProtegido
                  documento={cliente.documento}
                  tipo={cliente.documento_tipo}
                  tamanhoIcone={12}
                  podeRevelar={podeVerDocumento}
                  onRevelar={() => registrarAcessoDocumento(cliente.id, usuario)}
                />
              )}
              {cliente.endereco && <span><LuMapPin size={12} className="cliente-detalhe__icone-contato" /> {cliente.endereco}</span>}
            </div>
          </div>
          <button onClick={onEditar} className="cliente-detalhe__btn-editar">
            <LuPencil size={14} /> Editar
          </button>
          {/* Não havia nenhuma forma de tirar um cliente do cadastro: só
              "Editar" e o X de fechar. A ação fica aqui, ao lado de
              "Editar", em vermelho e atrás de uma confirmação que diz o
              que acontece — e só para gerente/admin (CLIENTES.md). */}
          {podeExcluir && (
            <button
              onClick={() => { setConfirmandoExclusao(true); setErroExclusao(null); }}
              disabled={carregando}
              className="cliente-detalhe__btn-excluir"
              title={carregando ? "Conferindo o fiado do cliente" : "Excluir cliente"}
            >
              <LuTrash2 size={14} /> Excluir
            </button>
          )}
          <button aria-label="Fechar" onClick={onClose} className="cliente-detalhe__btn-icone">
            <LuX size={18} />
          </button>
        </div>

        <div className="cliente-detalhe__corpo">

          {confirmandoExclusao && (
            <div className="cliente-detalhe__confirmar-exclusao" role="alertdialog" aria-label="Confirmar exclusão do cliente">
              <div className="cliente-detalhe__confirmar-titulo">
                Excluir {cliente.nome} do cadastro?
              </div>
              <div className="cliente-detalhe__confirmar-texto">
                {textoDaExclusao}
              </div>
              {erroExclusao && (
                <div className="cliente-detalhe__confirmar-erro">
                  <LuCircleAlert size={14} /> {erroExclusao}
                </div>
              )}
              <div className="cliente-detalhe__confirmar-acoes">
                <button onClick={() => setConfirmandoExclusao(false)} className="cliente-detalhe__btn-pequeno">
                  {exclusaoLiberada || carregando ? "Cancelar" : "Entendi"}
                </button>
                {exclusaoLiberada && (
                  <button
                    onClick={handleExcluir}
                    disabled={excluindo}
                    className="cliente-detalhe__btn-confirmar-exclusao"
                  >
                    {excluindo ? "Excluindo..." : "Sim, excluir"}
                  </button>
                )}
              </div>
            </div>
          )}

          {erro && (
            <div className="clientes-view__alerta clientes-view__alerta--detalhe" role="alert">
              <LuCircleAlert size={16} /> {erro}
            </div>
          )}
          {erroBaixa && (
            <div className="clientes-view__alerta clientes-view__alerta--detalhe" role="alert">
              <LuCircleAlert size={16} /> {erroBaixa}
            </div>
          )}

          {carregando ? (
            <div className="cliente-detalhe__msg-carregando">Carregando histórico...</div>
          ) : (
            <>
              {/* Saldo devedor — destaque claro: quem deve, quanto */}
              <div className={`cliente-detalhe__saldo cliente-detalhe__saldo--${saldoDevedor > 0 ? "devendo" : "quitado"}`}>
                <div>
                  <div className="cliente-detalhe__saldo-rotulo">Saldo de fiado</div>
                  <div className="cliente-detalhe__saldo-valor">
                    {saldoDevedor > 0 ? `${cliente.nome} deve ${formatarReais(saldoDevedor)}` : "Sem pendências"}
                  </div>
                </div>
                {saldoDevedor === 0 && <LuBadgeCheck size={26} className="cliente-detalhe__saldo-icone" />}
              </div>

              {/* Contas de fiado em aberto */}
              {contasEmAberto.length > 0 && (
                <div>
                  <div className="cliente-detalhe__secao-titulo">Contas em aberto</div>
                  <div className="cliente-detalhe__contas">
                    {contasEmAberto.map((l) => (
                      <div key={l.id} className="cliente-detalhe__conta">
                        <div>
                          <div className="cliente-detalhe__conta-descricao">{l.descricao ?? "Fiado"}</div>
                          <div className="cliente-detalhe__conta-venc">
                            Venc. {rotuloDiaBR(l.vencimento)}
                            {l.status === "vencido" && <span className="cliente-detalhe__conta-vencida"> · Vencido</span>}
                          </div>
                        </div>
                        <div className="cliente-detalhe__conta-acoes">
                          <div className="cliente-detalhe__conta-valor">{formatarReais(Number(l.valor))}</div>
                          {confirmandoId === l.id ? (
                            <div className="cliente-detalhe__confirmar-pagamento">
                              <button onClick={() => setConfirmandoId(null)} className="cliente-detalhe__btn-pequeno">
                                Cancelar
                              </button>
                              <button onClick={() => handleConfirmarPagamento(l.id)} disabled={baixando} className="cliente-detalhe__btn-confirmar-pagamento">
                                {baixando ? "..." : "Confirmar"}
                              </button>
                            </div>
                          ) : (
                            <button onClick={() => setConfirmandoId(l.id)} className="cliente-detalhe__btn-registrar">
                              Registrar pagamento
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Histórico de compras */}
              <div>
                <div className="cliente-detalhe__secao-titulo">Histórico de compras</div>
                {vendas.length === 0 ? (
                  <div className="cliente-detalhe__msg-vendas-vazio">Nenhuma venda registrada para este cliente ainda.</div>
                ) : (
                  <div className="cliente-detalhe__vendas">
                    {vendas.map((v) => (
                      <div key={v.id} className="cliente-detalhe__venda">
                        <div className="cliente-detalhe__venda-data">
                          {v.comanda ? `Comanda ${v.comanda}` : "Venda"} · {new Date(v.at).toLocaleDateString("pt-BR")}
                        </div>
                        <div className="cliente-detalhe__venda-valor">{formatarReais(Number(v.total))}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
