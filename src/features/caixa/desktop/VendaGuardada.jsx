import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";
import { formatarReais } from "@/lib/dinheiro";
import { useOffline } from "@/context/AppContext";
import {
  MOTIVO_DESCONTO_SEM_AUTORIZACAO,
  ENTRAR_COM_QUEM_AUTORIZA,
  AUTORIZAR_COM_A_SENHA,
  cargoAutorizaNoAparelho,
} from "@/features/caixa/regras/descontoNoBanco";
import {
  MOTIVO_VENDA_RECUSADA,
  VENDA_RECUSADA_NO_AVISO,
  VENDA_RECUSADA_DE_NOVO,
  ENTRAR_PARA_TENTAR_DE_NOVO,
  ENTRAR_DE_NOVO_NESTE_APARELHO,
  VENDA_SEM_DADOS_NO_AVISO,
  cargoGravaVenda,
  resumoDaVendaSemDados,
} from "@/features/caixa/regras/esperaDaFila";
import { useVendaGuardada } from "@/features/caixa/hooks/useVendaGuardada";
import { MOTIVO_CLIENTE_EXCLUIDO, VENDA_GUARDADA_CLIENTE_EXCLUIDO } from "@/features/clientes/regras/clienteComFiado";
import EnviarSemOCliente from "./EnviarSemOCliente";
import EscolherOutroCliente from "./EscolherOutroCliente";

// Uma venda guardada no aviso do caixa (rodada 210): o que ela é e, no desconto
// sem autorização, a senha do gerente para autorizar e enviar ali mesmo. O
// campo da senha só aparece para quem o banco deixa pedir desconto (caixa,
// gerente e admin); com outro cargo logado, diz quem precisa entrar (ajuste 1
// da revisão).
//
// Rodada 212 (TD050): a venda que o banco recusou por outro motivo tem o botão
// "Tentar de novo", para quem grava venda (caixa, gerente e admin). Nenhuma
// venda paga é descartada pela tela.
//
// Ajuste 2 da revisão: quem pode tentar de novo ou digitar a senha é decidido
// pelo mesmo cargo com que a fila decide o que espera (`cargoDaSessao`, o do
// token guardado do estabelecimento da sessão, com o da aba de reserva). Pelo
// cargo da aba, o aviso oferecia o botão e a fila punha a venda para esperar o
// caixa, com a caixa logada.
export default function VendaGuardada({ venda, aoLiberar }) {
  // `loginDaSessao` falso: o login guardado neste navegador é de outro
  // estabelecimento, e a fila não envia nada até alguém deste entrar de novo
  // (integração da rodada 212). O aviso não oferece ação que não aconteceria.
  const { cargoDaSessao, loginDaSessao = true } = useOffline();
  const {
    senha, setSenha, erro, enviando, podeAutorizar, autorizar, tentarDeNovo, enviarComOCliente,
  } = useVendaGuardada(venda, { aoLiberar });
  const gravaVenda = cargoGravaVenda(cargoDaSessao);
  const comanda = fmtComanda(venda.comanda) || "Venda sem comanda";
  // A venda guardada sem os dados (fila corrompida) não tem comanda nem total
  // (ajuste 1 da revisão da rodada 212: nada de total inventado). Ajuste 2: ela
  // diz o que é e quando foi guardada, e manda falar com o suporte, sem o
  // "Tentar de novo", porque não há o que mandar.
  const semDados = venda.total == null;
  const resumo = semDados
    ? resumoDaVendaSemDados(venda.enfileiradaEm)
    : `${comanda}, total ${formatarReais(venda.total)}${venda.desconto > 0 ? `, desconto de ${formatarReais(venda.desconto)}` : ""}`;

  return (
    <li className="aviso-vendas-guardadas__venda">
      <div className="aviso-vendas-guardadas__resumo">{resumo}</div>
      {semDados ? (
        <div className="aviso-vendas-guardadas__motivo">{VENDA_SEM_DADOS_NO_AVISO}</div>
      ) : !loginDaSessao ? (
        <div className="aviso-vendas-guardadas__acao">{ENTRAR_DE_NOVO_NESTE_APARELHO}</div>
      ) : venda.motivo === MOTIVO_VENDA_RECUSADA ? (
        <>
          <div className="aviso-vendas-guardadas__motivo">
            {venda.tentativas > 1 ? VENDA_RECUSADA_DE_NOVO : VENDA_RECUSADA_NO_AVISO}
          </div>
          {gravaVenda ? (
            <div className="aviso-vendas-guardadas__linha">
              <button type="button" disabled={enviando} onClick={tentarDeNovo} className="aviso-vendas-guardadas__botao">
                {enviando ? "Enviando..." : "Tentar de novo"}
              </button>
            </div>
          ) : (
            <div className="aviso-vendas-guardadas__acao">{ENTRAR_PARA_TENTAR_DE_NOVO}</div>
          )}
        </>
      ) : venda.motivo === MOTIVO_CLIENTE_EXCLUIDO ? (
        // Rodada 313: o cliente da venda foi excluído enquanto ela esperava, e o
        // banco recusa venda de cliente excluído. Sem "Tentar de novo": a
        // resposta seria a mesma. Rodada 317: sem fiado, ela sobe sem o cliente;
        // com fiado, com outro cliente, porque a dívida precisa de um dono. Se a
        // dívida não está guardada aqui, nenhum dos dois resolve: é o suporte.
        venda.fiado > 0 && !venda.dividaNaFila ? (
          <div className="aviso-vendas-guardadas__motivo">{VENDA_GUARDADA_CLIENTE_EXCLUIDO}</div>
        ) : venda.fiado > 0 ? (
          <EscolherOutroCliente fiado={venda.fiado} naoServe={venda.clienteNaoServe} podeEnviar={gravaVenda} enviando={enviando} erro={erro} aoEnviar={enviarComOCliente} />
        ) : (
          <EnviarSemOCliente podeEnviar={gravaVenda} enviando={enviando} erro={erro} aoEnviar={() => enviarComOCliente(null)} />
        )
      ) : venda.motivo !== MOTIVO_DESCONTO_SEM_AUTORIZACAO ? (
        <div className="aviso-vendas-guardadas__motivo">
          O total desta venda não fecha com a conta, e ela não pode entrar no caixa assim. Anote a comanda e o total e fale com o suporte.
        </div>
      ) : !cargoAutorizaNoAparelho(cargoDaSessao) ? (
        <>
          <div className="aviso-vendas-guardadas__motivo">
            O desconto desta venda ficou sem a autorização registrada.
          </div>
          <div className="aviso-vendas-guardadas__acao">{ENTRAR_COM_QUEM_AUTORIZA}</div>
        </>
      ) : (
        <form
          className="aviso-vendas-guardadas__form"
          onSubmit={(e) => { e.preventDefault(); autorizar(); }}
        >
          <div className="aviso-vendas-guardadas__motivo">
            O desconto desta venda ficou sem a autorização registrada.
          </div>
          <div className="aviso-vendas-guardadas__acao">{AUTORIZAR_COM_A_SENHA}</div>
          <div className="aviso-vendas-guardadas__linha">
            <input
              type="password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              placeholder="Senha do gerente ou admin"
              aria-label={`Senha do gerente ou admin para autorizar a ${comanda}`}
              // Autorização de GERENTE, não login de quem está no aparelho: o
              // navegador não preenche a senha salva (mesmo cuidado do checkout).
              name="autorizacao-gerente"
              autoComplete="new-password"
              data-1p-ignore
              data-lpignore="true"
              aria-invalid={erro ? true : undefined}
              disabled={enviando}
              className="aviso-vendas-guardadas__senha"
            />
            <button type="submit" disabled={!podeAutorizar} className="aviso-vendas-guardadas__botao">
              {enviando ? "Conferindo..." : "Autorizar e enviar"}
            </button>
          </div>
          {erro && (
            <div role="alert" className="aviso-vendas-guardadas__erro">{erro}</div>
          )}
        </form>
      )}
    </li>
  );
}
