import { DIAS_HISTORICO_LOCAL } from "@/features/relatorios/regras/relatorio";
import DescontoDasTaxas from "./DescontoDasTaxas";
import QuantoVaiCair from "./QuantoVaiCair";
import "./TaxasNoFinanceiro.css";

/**
 * As taxas das maquininhas dentro do Financeiro, no computador e no celular: o
 * que elas descontam no período e quanto do que já foi vendido ainda vai cair. No
 * lugar dos números, o motivo de eles não estarem ali e o botão que resolve.
 *
 * @param {{ contas: ReturnType<typeof import("@/features/financeiro/hooks/useTaxasNoPeriodo").useTaxasNoPeriodo>, mostraLucro: boolean, onCadastrar?: () => void, comoCadastrar: string }} p
 *   `mostraLucro`: a tela em volta mostra o lucro (o celular não), e as frases falam
 *   dele; sem `onCadastrar`, `comoCadastrar` diz onde se cadastra, ou a quem pedir
 */
export default function TaxasNoFinanceiro({ contas, mostraLucro, onCadastrar, comoCadastrar }) {
  const {
    estado, semEstabelecimento, taxas, vaiCair, faltamVendas, abrindo, online, temCadastro, formasAtivas, rotulos, antesDasVendas,
    tentarDeNovo,
  } = contas;

  if (faltamVendas && abrindo) return <p className="taxas-fin__nota">Carregando as vendas...</p>;
  // Nos dois casos a tela não tem como buscar sozinha o que faltou na abertura.
  if (faltamVendas || (estado === "erro" && semEstabelecimento)) {
    return (
      <div className="taxas-fin__aviso" role="alert">
        <span>
          {faltamVendas
            ? `O sistema ainda não conseguiu buscar as vendas, então ${mostraLucro ? "o lucro e as taxas das maquininhas" : "as taxas das maquininhas e o que ainda vai cair"} não podem ser calculados agora.`
            : `O sistema não conseguiu abrir os dados do estabelecimento, então as taxas das maquininhas não carregaram${mostraLucro ? " e o lucro não pode ser calculado agora" : ""}.`}
          {online ? " Recarregue para buscar." : " Sem internet agora. Quando ela voltar, recarregue."}
        </span>
        <button type="button" className="taxas-fin__btn" onClick={() => window.location.reload()} disabled={!online}>Recarregar</button>
      </div>
    );
  }
  if (estado === "erro") {
    return (
      <div className="taxas-fin__aviso" role="alert">
        <span>
          As taxas das maquininhas não carregaram, então{" "}
          {mostraLucro ? "o lucro não pode ser calculado agora." : "o desconto e o que ainda vai cair não podem ser calculados agora."}
        </span>
        <button type="button" className="taxas-fin__btn" onClick={tentarDeNovo}>Tentar de novo</button>
      </div>
    );
  }
  return (
    <>
      {antesDasVendas && (
        <p className="taxas-fin__nota">
          Este período começa antes dos últimos {DIAS_HISTORICO_LOCAL} dias. {mostraLucro ? "O lucro e as taxas só contam" : "As taxas só contam"} as vendas dos últimos{" "}
          {DIAS_HISTORICO_LOCAL} dias, então estão {mostraLucro ? "incompletos" : "incompletas"}.
        </p>
      )}
      {estado === "sem_acesso" && (
        <p className="taxas-fin__nota">Só o gerente e o administrador veem as taxas das maquininhas.{mostraLucro && " O lucro desta tela está sem esse desconto."}</p>
      )}
      {estado === "pronto" && (temCadastro || taxas.semTaxa.length > 0) && (
        <div className="taxas-fin">
          <DescontoDasTaxas taxas={taxas} temCadastro={temCadastro} formasAtivas={formasAtivas} rotulos={rotulos} mostraLucro={mostraLucro} onCadastrar={onCadastrar} comoCadastrar={comoCadastrar} />
          {temCadastro && <QuantoVaiCair vaiCair={vaiCair} rotulos={rotulos} />}
        </div>
      )}
    </>
  );
}
