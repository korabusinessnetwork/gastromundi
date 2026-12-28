// ──────────────────────────────────────────────────────────────────
// Confirmacao — sucesso: nº do pedido + total + tempo estimado. Fecha e
// volta ao cardápio com a sacola já limpa (feedback humano de sucesso).
// ──────────────────────────────────────────────────────────────────
import { formatarPreco } from "@/features/delivery/delivery";
import { textoDoHorario } from "@/features/delivery/regras/agendamento";
import AvaliacaoPedido from "./AvaliacaoPedido";
import "./Confirmacao.css";

export default function Confirmacao({ resultado, tempoPreparo, slug, onFechar }) {
  const retirada = resultado?.tipo === "retirada";
  // Pedido agendado (rodada 300): vazio no pedido que vai para agora.
  const marcado = textoDoHorario(resultado?.agendado, resultado?.hoje);
  return (
    // Sem fechar no fundo, ao contrário de todos os outros modais da vitrine.
    // Aqui o número do pedido é a ÚNICA cópia que o cliente tem: não existe
    // acompanhamento, comprovante nem histórico, e a sacola já foi apagada no
    // aceite. Um toque fora do cartão — o lugar onde o polegar cai no celular
    // — apagava o número para sempre. A saída continua sendo a mais visível
    // da tela, que é o botão. (Prevenção de erro > mensagem de erro.)
    <div className="modal-fundo">
      <div className="modal-painel">
        <div className="modal-corpo">
          <div className="confirma">
            <div className="confirma__check">✓</div>
            <h2 className="confirma__titulo">{marcado ? "Pedido agendado!" : "Pedido enviado!"}</h2>
            {retirada && <p className="confirma__tipo">Retirada no local</p>}
            {marcado && (
              <p className="confirma__quando">
                <span>Seu pedido é para</span>
                <strong>{marcado}</strong>
              </p>
            )}
            <p className="confirma__numero">
              Nº do pedido: <strong>{resultado?.numero}</strong>
            </p>
            {resultado?.total != null && (
              <p className="confirma__total">{formatarPreco(resultado.total)}</p>
            )}
            <p className="linha-sacola__extra">
              O estabelecimento já recebeu seu pedido
              {marcado ? " e vai preparar para esse horário" : tempoPreparo ? ` · preparo em ~${tempoPreparo} min` : ""}.{" "}
              {retirada ? "O pagamento é na hora de retirar." : "O pagamento é na entrega."}
            </p>
            {/* Onde buscar, na tela que o cliente guarda. O número do pedido
                sozinho não serve para quem ainda precisa sair de casa. */}
            {retirada && resultado?.endereco_retirada && (
              <p className="confirma__retirada">
                Retire em <strong>{resultado.endereco_retirada}</strong>
              </p>
            )}
            {/* O número acima é a única cópia que o cliente tem. Dizer aqui
                que ele não precisa anotar nada — nem criar conta — é o que
                transforma a tela de despedida em acompanhamento. */}
            <p className="linha-sacola__extra confirma__acompanhar">
              Você acompanha este pedido em <strong>Meus pedidos</strong>, aqui mesmo
              no cardápio. Sem cadastro.
            </p>
            <button
              className="btn btn--fantasma confirma__voltar"
              onClick={onFechar}
            >
              Voltar ao cardápio
            </button>

            {/* Aqui e não depois: é o único momento em que o cliente ainda
                está na página. Não há conta, e-mail nem push para chamá-lo
                de volta — ou avalia agora, ou não avalia. O agendado ainda nem
                foi feito: perguntar como foi não faz sentido. */}
            {slug && !marcado && <AvaliacaoPedido slug={slug} />}
          </div>
        </div>
      </div>
    </div>
  );
}
