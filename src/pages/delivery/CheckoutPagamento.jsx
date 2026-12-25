// ──────────────────────────────────────────────────────────────────
// CheckoutPagamento — forma de pagamento NA ENTREGA (sem gateway):
// dinheiro (com "troco para quanto"), pix, cartão (crédito ou débito, e
// levar maquininha quando é entrega).
// Mostra o total (subtotal + taxa) e o troco calculado só para exibir —
// o servidor revalida tudo ao gravar o pedido.
// ──────────────────────────────────────────────────────────────────
import { useRef, useState } from "react";
import { calcularTroco, formatarPreco } from "@/features/delivery/delivery";
import {
  TIPOS_DE_CARTAO,
  tipoDeCartaoValido,
  totalDoPedido,
  trocoAbaixoDoTotal,
} from "@/features/delivery/regras/carrinho";
import { textoDoHorario } from "@/features/delivery/regras/agendamento";
import { useSairDoModal } from "./useSairDoModal";
import HorarioDoPedido from "./HorarioDoPedido";
import "./CheckoutPagamento.css";
import { LuBanknote, LuZap, LuCreditCard } from "react-icons/lu";

// "na entrega" vira "na retirada" quando o cliente vai buscar: prometer
// que o entregador leva a maquininha para quem vai ao balcão é prometer
// coisa que não vai acontecer.
function formasDePagamento(retirada) {
  const onde = retirada ? "na retirada" : "na entrega";
  return [
    { id: "dinheiro", nome: "Dinheiro", Icone: LuBanknote },
    { id: "pix", nome: `Pix ${onde}`, Icone: LuZap },
    { id: "cartao", nome: `Cartão ${onde}`, Icone: LuCreditCard },
  ];
}

export default function CheckoutPagamento({
  dados,
  subtotal,
  taxa,
  retirada = false,
  onMudar,
  onVoltar,
  onConfirmar,
  enviando,
  erro,
  temFora = false,
  onVerSacola,
  situacao = "agora",
  marcado = null,
  hoje = "",
  lojaAberta = true,
  temHorarios = false,
  acabouDeAbrir = false,
  lotou = false,
  abre = "",
  onEscolherHorario,
  onParaAgora,
}) {
  // Sair daqui: tocar fora ou apertar Esc. Arrastar para selecionar
  // texto dentro do painel NÃO fecha — era esse o defeito.
  const fundo = useSairDoModal(onVoltar);
  const FORMAS = formasDePagamento(retirada);
  // No centavo: 4,90 + 4,90 + 5,90 em ponto flutuante dava 15,700000000000001,
  // e quem digitava 15,70 para pagar exato lia que o valor era menor que o total.
  const total = totalDoPedido(subtotal, taxa);
  const troco = calcularTroco(dados.trocoPara, total);
  const trocoParaInvalido =
    dados.forma === "dinheiro" && trocoAbaixoDoTotal(dados.trocoPara, total);

  // Crédito ou débito é pergunta obrigatória do cartão: a bancada precisa
  // saber qual função passar na maquininha. Sem resposta, o botão não manda
  // o pedido, e sim leva o cliente até a pergunta (como o produto faz com o
  // grupo que falta), em vez de ficar apagado sem dizer por quê.
  const faltaTipoDoCartao = dados.forma === "cartao" && !tipoDeCartaoValido(dados.cartaoTipo);
  const [cobrarTipo, setCobrarTipo] = useState(false);
  const perguntaCartao = useRef(null);

  // Item que acabou na sacola: o servidor recusaria de novo. A saída é tirar
  // o item, então o caminho até a sacola fica aqui mesmo. Sem crédito ou
  // débito o botão continua tocável, porque o toque leva até a pergunta.
  // Sem horário, ou com o que caiu, o botão leva a escolher outro; se a loja não
  // tem o que oferecer, ou abriu nesse meio tempo, ele espera a resposta do
  // aviso (nada vai para agora por um toque a mais).
  const faltaHorario = situacao === "escolher" || (situacao === "caiu" && temHorarios);
  const horarioCaiu = situacao === "caiu" && !temHorarios;
  const travado = !dados.forma || trocoParaInvalido || temFora || enviando || horarioCaiu;

  function confirmar() {
    if (faltaTipoDoCartao) {
      setCobrarTipo(true);
      perguntaCartao.current?.scrollIntoView?.({ behavior: "smooth", block: "center" });
      return;
    }
    onConfirmar();
  }

  return (
    <div className="modal-fundo" {...fundo}>
      <div className="modal-painel">
        <div className="modal-topo">
          <h2 className="modal-titulo">Pagamento</h2>
          <button className="modal-fechar" onClick={onVoltar} aria-label="Voltar">
            ×
          </button>
        </div>

        <div className="modal-corpo">
          <p className="linha-sacola__extra checkout-pagamento__intro">
            {retirada
              ? "O pagamento é na hora de retirar. Escolha como quer pagar no balcão."
              : "O pagamento é na entrega. Escolha como quer pagar pro entregador."}
          </p>

          {/* Botão de verdade, não <div onClick>. Como div, a forma de
              pagamento não recebia foco nem tecla: quem navega por teclado ou
              leitor de tela tabulava do × direto para o "Confirmar pedido"
              desabilitado, sem NENHUM jeito de escolher como pagar. O checkout
              inteiro ficava impossível — e a única saída era desistir. */}
          {FORMAS.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`forma${dados.forma === f.id ? " forma--ativa" : ""}`}
              onClick={() => onMudar({ forma: f.id })}
              aria-pressed={dados.forma === f.id}
            >
              <span className="forma__emoji" aria-hidden="true"><f.Icone /></span>
              <span className="forma__nome">{f.nome}</span>
            </button>
          ))}

          {dados.forma === "dinheiro" && (
            <div className="campo checkout-pagamento__troco">
              <label className="campo__label" htmlFor="troco">
                Precisa de troco para quanto? (opcional)
              </label>
              <input
                id="troco"
                className="campo__input"
                inputMode="decimal"
                value={dados.trocoPara}
                onChange={(e) =>
                  onMudar({ trocoPara: e.target.value.replace(/[^\d.,]/g, "") })
                }
                placeholder="Ex.: 50"
              />
              {trocoParaInvalido && (
                <p className="linha-sacola__extra checkout-pagamento__troco-erro">
                  O valor precisa ser igual ou maior que o total ({formatarPreco(total)}).
                </p>
              )}
              {troco > 0 && (
                <p className="linha-sacola__extra checkout-pagamento__troco-valor">
                  Troco a levar: <strong>{formatarPreco(troco)}</strong>
                </p>
              )}
            </div>
          )}

          {dados.forma === "cartao" && (
            <div
              ref={perguntaCartao}
              className={`cartao-tipo${cobrarTipo && faltaTipoDoCartao ? " cartao-tipo--pendente" : ""}`}
              role="group"
              aria-labelledby="cartao-tipo-pergunta"
            >
              <p className="cartao-tipo__pergunta" id="cartao-tipo-pergunta">
                Crédito ou débito?
              </p>
              <div className="cartao-tipo__opcoes">
                {TIPOS_DE_CARTAO.map((t) => {
                  const ativo = dados.cartaoTipo === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      className={`cartao-tipo__opcao${ativo ? " cartao-tipo__opcao--ativa" : ""}`}
                      aria-pressed={ativo}
                      onClick={() => {
                        setCobrarTipo(false);
                        onMudar({ cartaoTipo: t.id });
                      }}
                    >
                      {t.nome}
                    </button>
                  );
                })}
              </div>
              {cobrarTipo && faltaTipoDoCartao && (
                <p className="linha-sacola__extra cartao-tipo__aviso" role="alert">
                  Escolha crédito ou débito para confirmar o pedido.
                </p>
              )}
            </div>
          )}

          {/* Levar a maquininha só existe na entrega. Na retirada o cartão é
              passado no balcão de qualquer jeito, e o interruptor só criava
              dúvida e escrevia "levar maquininha" na comanda do balcão. */}
          {dados.forma === "cartao" && !retirada && (
            <button
              type="button"
              className="forma forma--toggle"
              onClick={() => onMudar({ levarMaquininha: !dados.levarMaquininha })}
              aria-pressed={!!dados.levarMaquininha}
            >
              <span
                className={`opcao__marca${dados.levarMaquininha ? " opcao__marca--marcada" : ""}`}
              >
                {dados.levarMaquininha ? "✓" : ""}
              </span>
              <span className="forma__nome">Levar a maquininha de cartão</span>
            </button>
          )}

          <div className="resumo">
            <div className="resumo__linha">
              <span>Subtotal</span>
              <span>{formatarPreco(subtotal)}</span>
            </div>
            {/* Na retirada não existe taxa — mostrar "Taxa de entrega:
                Grátis" num pedido que ninguém vai entregar é linha de
                resumo que só confunde. */}
            <div className="resumo__linha">
              <span>{retirada ? "Retirada no local" : "Taxa de entrega"}</span>
              <span>{retirada ? "Sem taxa" : Number(taxa) > 0 ? formatarPreco(taxa) : "Grátis"}</span>
            </div>
            <div className="resumo__linha resumo__linha--total">
              <span>Total</span>
              <span>{formatarPreco(total)}</span>
            </div>
          </div>

          <HorarioDoPedido
            situacao={situacao}
            marcado={marcado}
            hoje={hoje}
            aberto={lojaAberta}
            temHorarios={temHorarios}
            acabouDeAbrir={acabouDeAbrir}
            lotou={lotou}
            abre={abre}
            onEscolher={onEscolherHorario}
            onParaAgora={onParaAgora}
          />

          {/* Falha no envio aparece AQUI, dentro da folha de pagamento. Na
              página ela ficava atrás do modal (position:fixed) — o cliente
              clicava em confirmar e não via absolutamente nada acontecer. */}
          {erro && (
            <div className="vitrine__aviso vitrine__aviso--erro" role="alert">
              {erro}
            </div>
          )}

          {/* O cardápio foi conferido de novo depois da recusa (ou sozinho,
              com a vitrine aberta) e um item da sacola não está mais lá. */}
          {temFora && (
            <div className="vitrine__aviso vitrine__aviso--erro">
              <span>Um item da sua sacola acabou. Tire o item marcado para continuar.</span>
              {onVerSacola && (
                <button type="button" className="vitrine__aviso-acao" onClick={onVerSacola}>
                  Ir para a sacola
                </button>
              )}
            </div>
          )}

          {faltaHorario ? (
            <button type="button" className="btn btn--primario" onClick={onEscolherHorario}>
              <span>{situacao === "caiu" ? "Escolher outro horário" : "Escolher o dia e o horário"}</span>
            </button>
          ) : (
            <button
              className={`btn btn--primario${faltaTipoDoCartao ? " btn--bloqueado" : ""}`}
              onClick={confirmar}
              disabled={travado}
              aria-disabled={faltaTipoDoCartao || undefined}
            >
              <span>
                {enviando
                  ? "Enviando pedido…"
                  : faltaTipoDoCartao
                    ? "Escolha crédito ou débito"
                    : situacao === "marcado"
                      ? `Agendar para ${textoDoHorario(marcado, hoje)}`
                      : "Confirmar pedido"}
              </span>
              <span className="btn__preco">{formatarPreco(total)}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
